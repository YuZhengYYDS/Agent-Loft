/** Chooses what a supervised standalone server boots. A committed slot never falls through to the base tarball unproven. */
import { statBaseTarballLauncher } from '../../../../shared/remote-runtime/loftd-distribution/loftd-base-tarball-launcher'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  compareAppVersions,
  isValidAppVersion
} from '../../../../shared/app-lifecycle/identity/app-version'
import type { ServeRuntimeSelection } from '../../../../shared/remote-runtime/serve-supervisor/loftd-local-serve-selection'
import {
  LOFTD_STANDALONE_TARBALL_CORE_ARTIFACTS,
  loftdTarballCoreArtifactsFor,
  parseLoftdServerTarballManifest,
  type LoftdServerTarballManifest
} from '../../../../shared/remote-runtime/serve-supervisor/loftd-supervised-update-handoff'
import type { LoftdActivationRecord } from '../../../../main/managed-server/activation/loftd-activation-record'
import type { LoftdHostTransport } from '../../../../main/managed-server/install/loftd-host-transport'
import {
  computeRemoteInstallDir,
  createLocalLoftdHostTransport,
  getRemoteHostPlatform,
  isRemoteInstallComplete,
  ORCAD_INSTALL_MODEL,
  readLoftdActivationRecordStrict,
  readRemoteLoftdBuildHash,
  recoverInterruptedLoftdActivation,
  rollBackUnchangedLoftdActivation
} from '../../../../main/managed-server/loftd-serve-update-runtime'
import type { RemoteHostPlatform } from '../../../../main/ssh/remote-host/ssh-remote-platform'
import { errorMessage } from '../../../../shared/errors/error-message'
import { isFile, resolveLoftdSlotRuntime } from './serve-loftd-pinned-runtime'
import {
  rememberSupervisorFenceTokens,
  supervisedLoftdRecoveryOptions,
  supervisedLoftdSlotOptions
} from './serve-loftd-recovery-options'

export type ResolvedActiveLoftdSlot = Extract<ServeRuntimeSelection, { kind: 'orcad' }> & {
  slotDir: string
  nodeSha256: string | null
  appVersion: string
}

export type SupervisedLoftdBootBlocked = {
  kind: 'blocked'
  code: string
  /** The slot the record names as active, when one could be read. */
  slot: string | null
  /** Another run or a later attempt may clear it; otherwise an operator must. */
  retry: boolean
  diagnostic: string
}

export type SupervisedLoftdBoot =
  | {
      kind: 'base'
      reason:
        | 'not-node-tarball'
        | 'standalone-bun'
        | 'no-active-slot'
        | 'newer-base'
        | 'rolled-back'
    }
  | { kind: 'active'; slot: ResolvedActiveLoftdSlot }
  | SupervisedLoftdBootBlocked

type BootOptions = {
  appRoot: string
  userDataPath: string
  conn: LoftdHostTransport
  host: RemoteHostPlatform
  log?: (line: string) => void
}

export async function readBaseTarballManifest(
  appRoot: string
): Promise<LoftdServerTarballManifest | null> {
  try {
    await statBaseTarballLauncher(appRoot)
    return parseLoftdServerTarballManifest(await readFile(join(appRoot, 'VERSION'), 'utf8'))
  } catch {
    return null
  }
}

/** Null names what is missing through `onMissing`; a slot is usable only with its executable runtime. */
async function resolveSlot(
  options: BootOptions,
  version: string,
  appVersion: string,
  onMissing: (what: string) => void
): Promise<ResolvedActiveLoftdSlot | null> {
  const slotDir = computeRemoteInstallDir(ORCAD_INSTALL_MODEL, options.userDataPath, version)
  const resolved = await resolveLoftdSlotRuntime(options, slotDir)
  if (!resolved) {
    onMissing('its runtime executable')
    return null
  }
  const required = resolved.isStandalone
    ? LOFTD_STANDALONE_TARBALL_CORE_ARTIFACTS
    : loftdTarballCoreArtifactsFor(resolved.entry)
  const complete = await isRemoteInstallComplete(
    options.conn,
    { ...ORCAD_INSTALL_MODEL, requiredArtifacts: () => [...required] },
    slotDir,
    options.host
  )
  if (!complete) {
    onMissing('a required slot file')
    return null
  }
  return {
    kind: 'orcad',
    runtime: resolved.runtime,
    entry: resolved.entry,
    version,
    slotDir,
    nodeSha256: resolved.nodeSha256,
    appVersion
  }
}

function compareActiveToBase(
  base: LoftdServerTarballManifest | null,
  record: Pick<LoftdActivationRecord, 'active' | 'activeAppVersion'>
): number | null {
  const activeApp = record.active ? record.activeAppVersion : undefined
  if (!base || !activeApp || !isValidAppVersion(activeApp) || !isValidAppVersion(base.appVersion)) {
    return null
  }
  return compareAppVersions(activeApp, base.appVersion)
}

/** True when a strictly newer manual base tarball outranks the committed active slot. */
export function baseOutranksActiveSlot(
  base: LoftdServerTarballManifest | null,
  record: Pick<LoftdActivationRecord, 'active' | 'activeAppVersion'>
): boolean {
  return (compareActiveToBase(base, record) ?? 0) < 0
}

/** Reconciles a journal or fence before anything reads the record; only an undo to the base hashes it. */
async function recoverInterruptedActivation(
  options: BootOptions,
  base: LoftdServerTarballManifest
): Promise<SupervisedLoftdBootBlocked | null> {
  const baseDir = join(options.appRoot, 'orcad')
  const recovery = await recoverInterruptedLoftdActivation({
    ...supervisedLoftdRecoveryOptions(options),
    fallbackIncumbent: async (recordBefore) => {
      if (recordBefore.active && !baseOutranksActiveSlot(base, recordBefore)) {
        return null
      }
      return {
        version: base.loftdVersion,
        remoteDir: baseDir,
        buildHash: await readRemoteLoftdBuildHash(options, baseDir)
      }
    }
  })
  if (recovery.outcome === 'none') {
    return null
  }
  if (recovery.outcome === 'recovered') {
    options.log?.(
      `[serve] Reconciled an interrupted server update (${recovery.resolution}, active ${recovery.activeVersion ?? 'base tarball'}).`
    )
    return null
  }
  return {
    kind: 'blocked',
    code: recovery.code,
    slot: null,
    retry: recovery.outcome === 'pending',
    diagnostic: `An interrupted server update is not reconciled (${recovery.code}): ${recovery.reason}`
  }
}

async function rollBackUnusableSlot(
  options: BootOptions,
  base: LoftdServerTarballManifest,
  record: LoftdActivationRecord,
  missing: string
): Promise<SupervisedLoftdBoot> {
  const active = record.active ?? ''
  let predecessor: ResolvedActiveLoftdSlot | null = null
  const result = await rollBackUnchangedLoftdActivation(supervisedLoftdSlotOptions(options), {
    activeVersion: active,
    provePredecessor: async (current) => {
      if (current.previous) {
        let lacks = ''
        predecessor = await resolveSlot(
          options,
          current.previous,
          current.previousAppVersion ?? base.appVersion,
          (what) => (lacks = what)
        )
        return predecessor
          ? { runtimeDir: predecessor.slotDir }
          : { refusal: `The previous slot ${current.previous} is missing ${lacks}.` }
      }
      const baseDir = join(options.appRoot, 'orcad')
      const recorded = current.previousBase
      if (!recorded) {
        return { refusal: 'The record does not identify the base build this update replaced.' }
      }
      if (
        recorded.loftdVersion !== base.loftdVersion ||
        recorded.buildHash !== (await readRemoteLoftdBuildHash(options, baseDir))
      ) {
        return {
          refusal: `The base tarball is no longer the ${recorded.loftdVersion} build this update replaced.`
        }
      }
      // The launcher hash proves identity, not that the build can still run.
      const baseArtifacts =
        base.runtime === 'standalone-bun'
          ? LOFTD_STANDALONE_TARBALL_CORE_ARTIFACTS
          : loftdTarballCoreArtifactsFor(
              (await resolveLoftdSlotRuntime(options, baseDir))?.entry ?? ''
            )
      const present = await Promise.all([
        ...baseArtifacts.map((artifact) => isFile(join(baseDir, artifact))),
        resolveLoftdSlotRuntime(options, baseDir).then((runtime) => runtime !== null)
      ])
      return present.every(Boolean)
        ? { runtimeDir: baseDir }
        : { refusal: 'The base tarball is missing a file or the runtime it needs to run.' }
    }
  })
  if (result.outcome === 'refused') {
    return {
      kind: 'blocked',
      code: result.code,
      slot: active,
      retry: result.retry,
      diagnostic:
        `Active server slot ${active} is missing ${missing} and was not rolled back ` +
        `(${result.code}): ${result.reason} The activation record` +
        `${record.snapshot ? ` and snapshot ${record.snapshot.dirName}` : ''} were left unchanged.`
    }
  }
  options.log?.(
    `[serve] Active server slot ${active} is missing ${missing}; profile state is unchanged, so rolled back to ${result.record.active ?? 'the base tarball'}.`
  )
  return predecessor
    ? { kind: 'active', slot: predecessor }
    : { kind: 'base', reason: 'rolled-back' }
}

export async function selectSupervisedLoftdBoot(
  options: BootOptions
): Promise<SupervisedLoftdBoot> {
  rememberSupervisorFenceTokens(options.userDataPath)
  const base = await readBaseTarballManifest(options.appRoot)
  if (!base) {
    return { kind: 'base', reason: 'not-node-tarball' }
  }
  let record: LoftdActivationRecord
  const target = { conn: options.conn, host: options.host, remoteHome: options.userDataPath }
  try {
    // Checked first: recovery reads the record leniently and may commit over damage.
    await readLoftdActivationRecordStrict(target)
    const interrupted = await recoverInterruptedActivation(options, base)
    if (interrupted) {
      return interrupted
    }
    record = await readLoftdActivationRecordStrict(target)
  } catch (error) {
    return {
      kind: 'blocked',
      code: 'loftd_boot_record_unreadable',
      slot: null,
      retry: false,
      diagnostic: `The server's activation state could not be read, so nothing was started and no slot was chosen: ${errorMessage(error)} The record, slots and snapshots were left unchanged; repair or remove the record to recover.`
    }
  }
  if (!record.active) {
    return { kind: 'base', reason: 'no-active-slot' }
  }
  const order = compareActiveToBase(base, record)
  // Only a provably newer manual tarball outranks a committed slot.
  if (order !== null && order < 0) {
    options.log?.(
      `[serve] Base tarball ${base.appVersion} is newer than active slot ${record.activeAppVersion}; booting the base tarball.`
    )
    return { kind: 'base', reason: 'newer-base' }
  }
  let missing = ''
  const slot = await resolveSlot(
    options,
    record.active,
    record.activeAppVersion ?? base.appVersion,
    (w) => (missing = w)
  )
  if (!slot) {
    return rollBackUnusableSlot(options, base, record, missing)
  }
  if (order !== null && order > 0) {
    options.log?.(
      `[serve] Active slot ${record.activeAppVersion} (${record.active}) outranks older base tarball ${base.appVersion}; booting the active slot.`
    )
  }
  return { kind: 'active', slot }
}

/** Updates are supervised on Linux x64/arm64 only; everything else boots as it always has. */
export function selectThisSupervisedLoftdBoot(
  appRoot: string,
  userDataPath: string,
  log: (line: string) => void = (line) => process.stderr.write(`${line}\n`)
): Promise<SupervisedLoftdBoot> {
  if (process.platform !== 'linux' || (process.arch !== 'x64' && process.arch !== 'arm64')) {
    return Promise.resolve({ kind: 'base', reason: 'not-node-tarball' })
  }
  return selectSupervisedLoftdBoot({
    appRoot,
    userDataPath,
    conn: createLocalLoftdHostTransport(),
    host: getRemoteHostPlatform(`linux-${process.arch}`),
    log
  })
}
