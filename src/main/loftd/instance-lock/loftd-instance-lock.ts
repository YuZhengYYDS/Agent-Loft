// Lock before profile load to prevent concurrent writers; terminal daemons own separate endpoints
// and deliberately survive runtime lock release and restart.
import { randomUUID } from 'node:crypto'
import { linkSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { hostname, userInfo } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import {
  compareOrcadProcessIdentity,
  readOrcadProcessIncarnation,
  readOrcadProcessName,
  readOrcadProcessStartedAtMs,
  type OrcadProcessIdentityVerdict,
  type OrcadProcessIncarnation
} from './loftd-process-start-time'
import {
  assertOrcadDataRootIsPrivate,
  OrcadInstanceLockError,
  type OrcadDataRootPrivacyHooks
} from './loftd-data-root-privacy'
import {
  hasErrorCode,
  isProcessAlive
} from '../../daemon/endpoint/identity/daemon-process-inspection'
import { profileStateAccessMachineIdentity } from '../../persistence/profile-state/access/profile-state-access-identity'
import { orcadDataRootIsOnLocalDisk } from './loftd-data-root-locality'
import type { OrcadReclaimHintRuntime } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-stale-lock-reclaim'
import { reclaimedUnexpectedExit } from '../host-lifecycle/loftd-unexpected-exit'
import type { OrcadUnexpectedExit } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-unexpected-exit'
import {
  orcadLockHolderLocality,
  orcadLockHolderUnverifiableError
} from './loftd-lock-holder-locality'
import {
  orcadLockPeer,
  orcadLockSelf,
  orcadPeerIsLiveCloneMachine
} from './loftd-lock-clone-machine'
import {
  MAX_ORCAD_LOCK_BYTES,
  readBoundedLockFile,
  reclaimAndPublish,
  unlinkQuietly,
  type OrcadLockRecoveryOwner
} from './loftd-instance-lock-reclaim'
import {
  describeLockHolder,
  parseOrcadInstanceLockRecord,
  type OrcadLockRecord
} from './loftd-instance-lock-record'
import { holdOrcadInstanceLock, type OrcadInstanceLock } from './loftd-instance-lock-hold'
import { possiblyReusedPidError } from './loftd-instance-lock-reused-pid'
import {
  LEGACY_DAEMON_LOCK_FILE,
  LEGACY_LOFTD_LOCK_ROLE
} from '../../../shared/legacy/orca-persisted-names'
import { LOFT_NAMES_GENERATION } from '../../legacy-migration/loft-names-generation'

export const ORCAD_LOCK_FILE_NAME = 'agent-loft-daemon.lock'
// legacy-read: Agent Loft <=1.7.0 and older remote servers hold this name.
export const LEGACY_ORCAD_LOCK_FILE_NAME = LEGACY_DAEMON_LOCK_FILE
/** Readers try the current name first; a host from 1.7.0 or older holds only the legacy one. */
export const ORCAD_LOCK_FILE_NAMES = [ORCAD_LOCK_FILE_NAME, LEGACY_ORCAD_LOCK_FILE_NAME] as const
// Allow old torn writes time to complete before treating garbled records as abandoned.
const GARBLED_LOCK_GRACE_MS = 10_000

export type OrcadInstanceLockHooks = OrcadDataRootPrivacyHooks & {
  identity?: () => string
  version?: () => string
  now?: () => Date
  /** EPERM still proves the process exists. */
  processIsAlive?: (pid: number) => boolean
  startedAtMs?: (pid: number) => number | null
  incarnation?: (pid: number) => OrcadProcessIncarnation | null
  ownerUid?: (pid: number) => number | null
  processName?: (pid: number) => string | null
  /** Only differs can reject a live PID’s identity. */
  holderIdentity?: (record: OrcadLockRecord) => OrcadProcessIdentityVerdict
  /** Desktop callers must first hold Electron’s single-instance lock to reclaim desktop records. */
  role?: typeof LEGACY_LOFTD_LOCK_ROLE | 'desktop'
  /** Tighten and verify data-root permissions; defaults to on for the orcad role only. */
  enforcePrivateDataRoot?: boolean
  machineIdentity?: () => string | null
  /** Establishes locality for legacy machine-less records. */
  dataRootIsOnLocalDisk?: (dataRoot: string) => boolean
  /** Explicit stale-reclaim confirmation permits judging otherwise unverifiable PIDs locally. */
  reclaimConfirmed?: (record: OrcadLockRecord, role: 'holder' | 'recovery-owner') => boolean
  reclaimHintRuntime?: OrcadReclaimHintRuntime | null
  bootStartedAtMs?: () => number | null
  /** Another process now holds the lock, so this one no longer has the data root to itself. */
  onExclusivityLost?: () => void
}

function defaultIdentity(): string {
  // POSIX names can repeat across containers; filesystem permissions enforce numeric UIDs.
  return process.platform === 'win32'
    ? (userInfo().username ?? 'unknown')
    : String(process.getuid?.() ?? 'unknown')
}

/** Reclaim dead holders only; preserve live or foreign-identity ownership.
 *  Until 1.8.0 this also holds 1.7.0's orcad.lock: a 1.7.0 serve supervisor survives the app
 *  update and may restart a 1.7.0 host, which checks only that name. */
export function acquireOrcadInstanceLock(
  dataRoot: string,
  hooks: OrcadInstanceLockHooks = {}
): OrcadInstanceLock {
  let lost = false
  const once: OrcadInstanceLockHooks = {
    ...hooks,
    onExclusivityLost: () => {
      if (!lost) {
        lost = true
        hooks.onExclusivityLost?.()
      }
    }
  }
  const current = acquireLockFile(dataRoot, once, ORCAD_LOCK_FILE_NAME)
  let legacy: OrcadInstanceLock
  try {
    legacy = acquireLockFile(dataRoot, once, LEGACY_ORCAD_LOCK_FILE_NAME)
  } catch (error) {
    current.release({ keepUnexpectedExit: true })
    throw error
  }
  return {
    path: current.path,
    record: current.record,
    previousUnexpectedExit: current.previousUnexpectedExit ?? legacy.previousUnexpectedExit,
    release: (options) => {
      try {
        legacy.release(options)
      } finally {
        current.release(options)
      }
    }
  }
}

function acquireLockFile(
  dataRoot: string,
  hooks: OrcadInstanceLockHooks,
  lockName: string
): OrcadInstanceLock {
  const identity = (hooks.identity ?? defaultIdentity)()
  const isAlive = hooks.processIsAlive ?? isProcessAlive
  const readStartedAt = hooks.startedAtMs ?? readOrcadProcessStartedAtMs
  const readIncarnation = hooks.incarnation ?? readOrcadProcessIncarnation
  const holderIdentity =
    hooks.holderIdentity ??
    ((holder: OrcadLockRecord) =>
      compareOrcadProcessIdentity(holder.pid, holder, {
        startedAtMs: readStartedAt,
        incarnation: readIncarnation,
        ownerUid: hooks.ownerUid,
        platform: hooks.platform
      }))

  try {
    mkdirSync(dataRoot, { recursive: true, mode: 0o700 })
  } catch (error) {
    throw new OrcadInstanceLockError(
      'orcad_data_root_unusable',
      `Cannot create the orcad data root ${dataRoot}: ${error instanceof Error ? error.message : String(error)}`
    )
  }
  // Desktop profiles retain existing permissions; orcad tightens its own roots.
  if (
    hooks.enforcePrivateDataRoot ??
    (hooks.role ?? LEGACY_LOFTD_LOCK_ROLE) === LEGACY_LOFTD_LOCK_ROLE
  ) {
    assertOrcadDataRootIsPrivate(dataRoot, hooks)
  }

  const lockPath = join(dataRoot, lockName)
  const machineIdentity = (hooks.machineIdentity ?? profileStateAccessMachineIdentity)()
  const record: OrcadLockRecord = {
    pid: process.pid,
    startedAtMs: readStartedAt(process.pid),
    ...readIncarnation(process.pid),
    identity,
    version: (
      hooks.version ??
      (() => process.env.AGENT_LOFT_VERSION ?? process.env.ORCA_VERSION ?? 'unknown')
    )(),
    acquiredAt: (hooks.now ?? (() => new Date()))().toISOString(),
    nonce: randomUUID(),
    role: hooks.role ?? LEGACY_LOFTD_LOCK_ROLE,
    ...(machineIdentity ? { machineIdentity } : {}),
    host: hostname(),
    names: LOFT_NAMES_GENERATION
  }
  const serialized = JSON.stringify(record)
  const platform = hooks.platform ?? process.platform
  const self = orcadLockSelf(record, Date.parse(record.acquiredAt), hooks.bootStartedAtMs?.())

  // Stage then hard-link so canonical records are always complete and never overwrite a holder.
  const publishContents = (contents: string): boolean => {
    const staged = `${lockPath}.staged-${process.pid}-${randomUUID()}`
    try {
      writeFileSync(staged, contents, { flag: 'wx', mode: 0o600 })
      linkSync(staged, lockPath)
      return true
    } catch (error) {
      if (hasErrorCode(error, 'EEXIST')) {
        return false
      }
      throw new OrcadInstanceLockError(
        'orcad_data_root_unusable',
        `Cannot write the orcad instance lock ${lockPath}: ${error instanceof Error ? error.message : String(error)}`
      )
    } finally {
      unlinkQuietly(staged)
    }
  }
  const publish = (): boolean => publishContents(serialized)

  const lockFor = (
    previousUnexpectedExit: OrcadUnexpectedExit | null = null,
    reclaimedContents?: string
  ): OrcadInstanceLock =>
    holdOrcadInstanceLock(lockPath, record, publish, {
      previousUnexpectedExit,
      restoreReclaimedRecord: reclaimedContents
        ? () => {
            try {
              publishContents(reclaimedContents)
            } catch {
              // Losing the notice is better than failing the caller's release.
            }
          }
        : undefined,
      onExclusivityLost: hooks.onExclusivityLost ?? (() => {})
    })
  if (publish()) {
    return lockFor()
  }

  const dataRootIsLocal = (): boolean =>
    (hooks.dataRootIsOnLocalDisk ?? orcadDataRootIsOnLocalDisk)(dataRoot)
  const judgedHere = (holder: OrcadLockRecord, role: 'holder' | 'recovery-owner'): boolean => {
    const peer = orcadLockPeer(holder, role === 'holder' ? lockPath : null)
    const locality = orcadLockHolderLocality(peer, self, dataRootIsLocal, platform)
    return (
      locality === 'local' || (locality === 'unknown' && !!hooks.reclaimConfirmed?.(holder, role))
    )
  }
  const recoveryOwner: OrcadLockRecoveryOwner = {
    record: serialized,
    exited: (ownerRecord) => {
      const owner = parseOrcadInstanceLockRecord(ownerRecord)
      return Boolean(
        owner &&
        owner.identity === identity &&
        judgedHere(owner, 'recovery-owner') &&
        (!isAlive(owner.pid) || holderIdentity(owner) === 'differs')
      )
    }
  }

  const existingContents = readBoundedLockFile(lockPath)
  if (existingContents === null) {
    // Unreadable records cannot prove their holder exited.
    throw new OrcadInstanceLockError(
      'orcad_instance_lock_unreadable',
      `The orcad instance lock at ${lockPath} is unreadable or larger than ` +
        `${MAX_ORCAD_LOCK_BYTES} bytes. Refusing to reclaim it without proof that its holder ` +
        'has exited. Stop orcad and remove the stale lock manually.'
    )
  }
  const existing = parseOrcadInstanceLockRecord(existingContents)
  if (!existing) {
    // Old torn writes become reclaimable only after the writer grace period.
    if (garbledLockIsAbandoned(lockPath)) {
      reclaimAndPublish(lockPath, dataRoot, existingContents, publish, recoveryOwner)
      return lockFor()
    }
    throw new OrcadInstanceLockError(
      'orcad_instance_lock_held',
      `The orcad instance lock at ${lockPath} is still being written by another process. Retry.`
    )
  }
  if (existing.identity !== identity) {
    throw new OrcadInstanceLockError(
      'orcad_instance_lock_foreign_identity',
      `The orcad data root ${dataRoot} is locked by identity ${existing.identity} (pid ` +
        `${existing.pid}); this process runs as ${identity}. Two identities sharing one data ` +
        'root corrupts it. Give each its own ORCA_USER_DATA.'
    )
  }
  const holder = orcadLockPeer(existing, lockPath)
  if (!judgedHere(existing, 'holder')) {
    // Foreign/unverifiable PIDs prove neither absence nor reuse here.
    throw orcadLockHolderUnverifiableError({
      holder: `${describeLockHolder(existing)} (pid ${existing.pid}, started ${existing.acquiredAt})`,
      foreign: orcadLockHolderLocality(holder, self, dataRootIsLocal, platform) === 'foreign',
      ...(orcadPeerIsLiveCloneMachine(holder, self, dataRootIsLocal, platform)
        ? { cloneMachine: { role: hooks.role ?? LEGACY_LOFTD_LOCK_ROLE } }
        : {}),
      dataRoot,
      lockPath,
      hintRuntime:
        hooks.reclaimHintRuntime !== undefined
          ? hooks.reclaimHintRuntime
          : hooks.role === 'desktop'
            ? null
            : { execPath: process.execPath, entry: process.argv[1] }
    })
  }
  // Electron’s already-held lock proves other desktop instances absent despite PID reuse.
  const staleDesktopRecord = hooks.role === 'desktop' && existing.role === 'desktop'
  const verdict = staleDesktopRecord || !isAlive(existing.pid) ? null : holderIdentity(existing)
  if (verdict === 'unproven' && !existing.bootId) {
    throw possiblyReusedPidError(lockPath, existing, hooks.processName ?? readOrcadProcessName)
  }
  if (verdict !== null && verdict !== 'differs') {
    throw new OrcadInstanceLockError(
      'orcad_instance_lock_held',
      `${describeLockHolder(existing)} (pid ${existing.pid}, started ` +
        `${existing.acquiredAt || 'unknown'}) already owns the data root ${dataRoot}. Stop it ` +
        'before starting another, or use a different ORCA_USER_DATA.'
    )
  }
  reclaimAndPublish(lockPath, dataRoot, existingContents, publish, recoveryOwner)
  return lockFor(reclaimedUnexpectedExit(existing, record, self.bootStartedAtMs), existingContents)
}

function garbledLockIsAbandoned(lockPath: string): boolean {
  try {
    return Date.now() - statSync(lockPath).mtimeMs > GARBLED_LOCK_GRACE_MS
  } catch {
    return false
  }
}
