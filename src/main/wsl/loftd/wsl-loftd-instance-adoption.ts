/** Adopt serving unrecorded orcad under the activation fence only when lock, readiness and installed build identify the same process. Never kill it without census; launching another loses the instance lock. Normal update admission handles version changes. */
import {
  parseLoftdInstanceLockRecord,
  type LoftdLockRecord
} from '../../loftd/instance-lock/loftd-instance-lock-record'
import { compareLoftdProcessIdentity } from '../../loftd/instance-lock/loftd-process-start-time'
import type { LoftdActivationRecord } from '../../managed-server/activation/loftd-activation-record'
import {
  readLoftdActivationRecord,
  writeLoftdActivationRecord
} from '../../managed-server/activation/loftd-activation-record-store'
import { evaluateLoftdActivation } from '../../managed-server/activation/loftd-activation-gate'
import { withLoftdActivationLock } from '../../managed-server/activation/loftd-activation-lock'
import { sameLoftdActivationRecord } from '../../managed-server/activation/loftd-activation-transaction'
import { readLoftdActivationTransaction } from '../../managed-server/activation/loftd-activation-transaction-store'
import { readRemoteLoftdManagedStopTarget } from '../../managed-server/lifecycle/loftd-managed-remote-stop'
import {
  loftdSlotDir,
  resolveLoftdSlotIdentity,
  type LoftdSlotOptions
} from '../../managed-server/activation/loftd-recovery-slot'
import { ORCAD_PID_FILENAME } from '../../managed-server/install/loftd-remote-host-support'
import {
  parseLoftdReadinessWaitOutput,
  readLoftdReadinessNowCommand
} from '../../managed-server/install/loftd-remote-readiness-wait'
import { readLoftdRemoteInstanceLock } from '../../managed-server/install/loftd-remote-record-file'
import { execLoftdRemote } from '../../managed-server/install/loftd-remote-runtime-control'
import {
  ORCAD_INSTALL_MODEL,
  remoteInstallDirName,
  remoteInstallVersionDirRegex
} from '../../managed-server/install/remote-install-model'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import {
  readWslGuestIdentity,
  wslGuestLoftdIncarnation,
  type WslGuestIdentity
} from '../execution/wsl-guest-process-identity'
import type { WslLoftdInstanceLockRead } from './wsl-loftd-connect-state-snapshot'

const LOCK_RECORD_MAX_BYTES = 64 * 1024
const UNRECORDED_LOFTD_CODE = 'wsl_orcad_unrecorded_instance_unverifiable'

export type WslLoftdAdoption =
  | { outcome: 'none' }
  | { outcome: 'adopted'; version: string; pid: number; record: LoftdActivationRecord }

export class WslLoftdUnrecordedInstanceError extends Error {
  readonly code = UNRECORDED_LOFTD_CODE
  constructor(message: string) {
    super(message)
    this.name = 'WslOrcadUnrecordedInstanceError'
  }
}

type LockHolder = { pid: number; version: string }

async function readLiveLockHolder(
  slot: LoftdSlotOptions,
  preRead?: WslLoftdInstanceLockRead
): Promise<LockHolder | null> {
  const { read } = await readLoftdRemoteInstanceLock(
    slot,
    slot.userDataDir,
    LOCK_RECORD_MAX_BYTES,
    preRead
  )
  const lock = read.state === 'present' ? parseLoftdInstanceLockRecord(read.raw) : null
  // Desktop-role or malformed locks identify no orcad to adopt.
  if (!lock || lock.role === 'desktop') {
    return null
  }
  // Adopt only proven-live holders; otherwise let the host's instance lock arbitrate launch.
  // The snapshot's identity counts only if it was read for this same pid.
  const known =
    preRead?.state === 'present' && preRead.holder?.pid === lock.pid ? preRead.holder.guest : null
  return (await lockHolderLiveness(slot, lock, known)) === 'live'
    ? { pid: lock.pid, version: lock.version }
    : null
}

type LockHolderLiveness = 'live' | 'unverifiable' | 'exited'

/** A PID is no identity after a distro restart reuses it: the lock's boot id and start ticks are. */
async function lockHolderLiveness(
  slot: LoftdSlotOptions,
  lock: LoftdLockRecord,
  known: WslGuestIdentity | null = null
): Promise<LockHolderLiveness> {
  const guest = known ?? (await readWslGuestIdentity(slot.conn, lock.pid))
  if (!guest) {
    return 'unverifiable'
  }
  const incarnation = wslGuestLoftdIncarnation(guest)
  // The guest answered, and no process has that PID.
  if (!incarnation) {
    return 'exited'
  }
  // Compare boot IDs case-insensitively because readers normalize them.
  const recorded = lock.bootId ? { ...lock, bootId: lock.bootId.toLowerCase() } : lock
  const verdict = compareLoftdProcessIdentity(lock.pid, recorded, {
    incarnation: () => incarnation,
    // Ignore wall-clock starts: guest clocks jump after host sleep.
    startedAtMs: () => null,
    platform: 'linux'
  })
  return verdict === 'matches' ? 'live' : verdict === 'differs' ? 'exited' : 'unverifiable'
}

async function readSlotPid(slot: LoftdSlotOptions, version: string): Promise<number | null> {
  const pidFile = joinRemotePath(slot.host, loftdSlotDir(slot, version), ORCAD_PID_FILENAME)
  const raw = await execLoftdRemote(slot, `cat ${quotePosixShell(pidFile)} 2>/dev/null || true`)
  const pid = Number.parseInt(raw.trim(), 10)
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

/** The holder's slot must publish readiness for this pid, from the build installed there. */
async function proveHolderServesItsSlot(slot: LoftdSlotOptions, holder: LockHolder): Promise<void> {
  const label = `An orcad (pid ${holder.pid}, ${holder.version}) is running in this distro but is not the recorded one`
  const dirName = remoteInstallDirName(ORCAD_INSTALL_MODEL, holder.version)
  if (!remoteInstallVersionDirRegex(ORCAD_INSTALL_MODEL).test(dirName)) {
    throw new WslLoftdUnrecordedInstanceError(`${label}, and its version is not a slot name.`)
  }
  const target = await readRemoteLoftdManagedStopTarget(slot, holder.version)
  if (target.state !== 'ready' || target.context.instance.pid !== holder.pid) {
    throw new WslLoftdUnrecordedInstanceError(
      `${label}, and it cannot be identified: ${target.state === 'refused' ? target.reason : 'its readiness names another process.'}`
    )
  }
  const identity = await resolveLoftdSlotIdentity(slot, holder.version)
  const readiness = parseLoftdReadinessWaitOutput(
    slot.host,
    await execLoftdRemote(slot, readLoftdReadinessNowCommand(slot.host, identity.remoteDir))
  )
  const verdict = evaluateLoftdActivation(
    readiness.state === 'ready' ? readiness.readiness : null,
    {
      buildHash: identity.buildHash,
      fullVersion: identity.version
    }
  )
  if (verdict.decision === 'reject') {
    throw new WslLoftdUnrecordedInstanceError(`${label}, and ${verdict.reason}`)
  }
}

function adoptedRecord(
  record: LoftdActivationRecord,
  version: string,
  now: Date
): LoftdActivationRecord {
  if (record.active === version) {
    return record
  }
  const { activeAppVersion, previousAppVersion: _previousAppVersion, ...rest } = record
  return {
    ...rest,
    active: version,
    previous: record.active ?? record.previous,
    ...(record.active && activeAppVersion ? { previousAppVersion: activeAppVersion } : {}),
    activatedAt: now.toISOString(),
    // Prelaunch snapshot belongs to another activation; rollback must not restore it.
    snapshot: null
  }
}

/** Adopt lock owners missing from record/pid file only with proof; otherwise refuse rather than launch into an occupied instance lock. */
export async function adoptUnrecordedWslLoftd(
  slot: LoftdSlotOptions,
  record: LoftdActivationRecord,
  now: () => Date = () => new Date(),
  /** This connect's snapshot of the lock; the fenced re-check below always reads the host. */
  preReadLock?: WslLoftdInstanceLockRead
): Promise<WslLoftdAdoption> {
  const holder = await readLiveLockHolder(slot, preReadLock)
  if (!holder) {
    return { outcome: 'none' }
  }
  if (
    record.active === holder.version &&
    (await readSlotPid(slot, holder.version)) === holder.pid
  ) {
    return { outcome: 'none' }
  }
  await proveHolderServesItsSlot(slot, holder)
  return withLoftdActivationLock(
    slot,
    async () => {
      const current = await readLoftdActivationRecord(slot)
      if (!sameLoftdActivationRecord(current, record)) {
        throw new WslLoftdUnrecordedInstanceError(
          'The activation record changed while an unrecorded orcad was being adopted. Retry.'
        )
      }
      if (await readLoftdActivationTransaction(slot)) {
        throw new WslLoftdUnrecordedInstanceError(
          'An interrupted activation is pending, so an unrecorded orcad cannot be adopted yet.'
        )
      }
      const again = await readLiveLockHolder(slot)
      if (again?.pid !== holder.pid || again.version !== holder.version) {
        throw new WslLoftdUnrecordedInstanceError(
          'The unrecorded orcad changed while it was being adopted. Retry.'
        )
      }
      const pidFile = joinRemotePath(
        slot.host,
        loftdSlotDir(slot, holder.version),
        ORCAD_PID_FILENAME
      )
      await execLoftdRemote(
        slot,
        `(umask 077 && printf '%s\\n' ${String(holder.pid)} > ${quotePosixShell(pidFile)})`
      )
      const next = adoptedRecord(current, holder.version, now())
      if (next !== current) {
        await writeLoftdActivationRecord(slot, next)
      }
      return {
        outcome: 'adopted' as const,
        version: holder.version,
        pid: holder.pid,
        record: next
      }
    },
    () => {
      throw new WslLoftdUnrecordedInstanceError(
        'Another Agent Loft is changing this distro’s server, so an unrecorded orcad cannot be adopted now.'
      )
    }
  )
}
