// The one move off a 1.7.x install: its record is retired, never rewritten in 1.8.0's place, so a 1.7.x desktop refuses before it uploads.
import { LOFT_RETIRED_LEGACY_RECORD_MARK } from '../../../shared/loft-persisted-names'
import {
  readBoundedLoftdRemoteRecord,
  writeAtomicLoftdRemoteRecord
} from '../install/loftd-remote-record-file'
import {
  execLoftdRemote,
  type LoftdRemoteExecTarget
} from '../install/loftd-remote-runtime-control'
import { loftdHostLayoutNames } from '../install/loftd-host-layout'
import { isWindowsRemoteHost, joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  parseLoftdActivationRecord,
  serializeLoftdActivationRecord,
  type LoftdActivationRecord
} from './loftd-activation-record'
import { loftdActivationPath, readLoftdActivationRecord } from './loftd-activation-record-store'
import { releaseLoftdActivationFence, withLoftdActivationLock } from './loftd-activation-lock'

/** 1.7.x shows this inside "activation record schemaVersion … is not 1". */
export const LOFTD_RETIRED_LEGACY_RECORD_MARK = LOFT_RETIRED_LEGACY_RECORD_MARK

const RECORD_MAX_BYTES = 64 * 1024

type HostTarget = LoftdRemoteExecTarget & { remoteHome: string }

/** Moving off a 1.7.x install: the caller holds its fence too, and `retained` says whether either fence stays. */
export type LoftdActivationCrossing = {
  legacyRemoteHome: string
  legacyFenceToken: string
  retained: () => boolean
  /** Where the committed server serves from; the candidate is verified on the 1.7.x root. */
  loftUserDataDir?: string
}

/** The 1.7.x root is where the candidate is verified and 1.7.x restored; both roots are absent in early journals. */
export type LoftdHostCrossingJournal = {
  legacyRemoteHome: string
  legacyFenceToken: string
  legacyUserDataDir?: string
  loftUserDataDir?: string
}

export type LoftdLegacyInstallRead =
  | { state: 'absent' }
  | { state: 'live'; record: LoftdActivationRecord }
  | { state: 'retired' }
  | { state: 'unreadable'; reason: string }

export function legacyLoftdHostView<T extends HostTarget>(options: T, legacyRemoteHome: string): T {
  return { ...options, remoteHome: legacyRemoteHome, hostLayout: 'legacy' }
}

export function isEmptyLoftdActivationRecord(record: LoftdActivationRecord): boolean {
  return record.active === null && record.previous === null
}

export async function readLegacyLoftdInstall(legacy: HostTarget): Promise<LoftdLegacyInstallRead> {
  const read = await readBoundedLoftdRemoteRecord(
    legacy,
    loftdActivationPath(legacy.host, legacy.remoteHome, 'legacy'),
    RECORD_MAX_BYTES
  )
  if (read.state === 'absent') {
    return read
  }
  if (isRetiredLegacyRecord(read.raw)) {
    return { state: 'retired' }
  }
  const parsed = parseLoftdActivationRecord(read.raw)
  return parsed.state === 'ok' ? { state: 'live', record: parsed.record } : parsed
}

function isRetiredLegacyRecord(raw: string): boolean {
  try {
    const parsed: unknown = JSON.parse(raw)
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      'schemaVersion' in parsed &&
      parsed.schemaVersion === LOFTD_RETIRED_LEGACY_RECORD_MARK
    )
  } catch {
    return false
  }
}

export function retireLegacyLoftdRecord(legacy: HostTarget): Promise<void> {
  return writeAtomicLoftdRemoteRecord(
    legacy,
    loftdActivationPath(legacy.host, legacy.remoteHome, 'legacy'),
    `${JSON.stringify({ schemaVersion: LOFTD_RETIRED_LEGACY_RECORD_MARK }, null, 2)}\n`
  )
}

/**
 * A host first set up by 1.8.0 has no 1.7.x record, so a 1.7.x desktop would install its own server
 * beside it. Not done on Windows: the record is read and written by the old layout's node.exe, which
 * a fresh 1.8.0 host lacks, so a Windows host first set up by 1.8.0 can still be left open to that.
 */
export async function retireAbsentLegacyLoftdInstall(legacy: HostTarget): Promise<void> {
  if (isWindowsRemoteHost(legacy.host)) {
    return
  }
  const names = loftdHostLayoutNames('legacy')
  const folder = joinRemotePath(legacy.host, legacy.remoteHome, names.remoteDir)
  const record = joinRemotePath(legacy.host, folder, names.activationRecord)
  const quoted = [quotePosixShell(folder), quotePosixShell(record)]
  // One round trip settles the common cases: a record is there, or the name is a notice file after a move.
  const found = (
    await execLoftdRemote(
      legacy,
      `if [ -d ${quoted[0]} ]; then if [ -e ${quoted[1]} ]; then echo record; else echo empty; fi; ` +
        `elif [ -e ${quoted[0]} ] || [ -L ${quoted[0]} ]; then echo other; else echo none; fi`
    )
  ).trim()
  if (found === 'record' || found === 'other') {
    return
  }
  await execLoftdRemote(legacy, `umask 077; mkdir -p ${quoted[0]}`)
  // The fence a crossing takes keeps a 1.7.x first install from writing its record between read and write.
  await withLoftdActivationLock(
    legacy,
    async () => {
      if ((await readLegacyLoftdInstall(legacy)).state === 'absent') {
        await retireLegacyLoftdRecord(legacy)
      }
    },
    () => undefined
  )
}

export function restoreLegacyLoftdRecord(
  legacy: HostTarget,
  record: LoftdActivationRecord
): Promise<void> {
  return writeAtomicLoftdRemoteRecord(
    legacy,
    loftdActivationPath(legacy.host, legacy.remoteHome, 'legacy'),
    serializeLoftdActivationRecord(record)
  )
}

/** Settle the old install after a crossing journal resolved: committed keeps it retired, restored brings its record back. */
export async function settleLegacyLoftdInstall(
  legacy: HostTarget,
  legacyFenceToken: string,
  outcome: { committed: true } | { committed: false; recordBefore: LoftdActivationRecord }
): Promise<void> {
  const current = await readLegacyLoftdInstall(legacy)
  if (outcome.committed) {
    if (current.state === 'live') {
      await retireLegacyLoftdRecord(legacy)
    }
  } else if (current.state !== 'live') {
    await restoreLegacyLoftdRecord(legacy, outcome.recordBefore)
  }
  // Only this crossing's fence: release leaves any other owner's in place.
  await releaseLoftdActivationFence(legacy, legacyFenceToken)
}

export function crossingJournal(
  crossing: LoftdActivationCrossing,
  legacyUserDataDir: string
): LoftdHostCrossingJournal {
  return {
    legacyRemoteHome: crossing.legacyRemoteHome,
    legacyFenceToken: crossing.legacyFenceToken,
    legacyUserDataDir,
    ...(crossing.loftUserDataDir ? { loftUserDataDir: crossing.loftUserDataDir } : {})
  }
}

/** Under both fences: another 1.8.0 desktop may have finished the move since this one looked. */
export async function locateCrossingActivationRecord(
  options: HostTarget,
  crossing: LoftdActivationCrossing | undefined
): Promise<
  { record: LoftdActivationRecord; crossing?: LoftdActivationCrossing } | { refusal: string }
> {
  const record = await readLoftdActivationRecord(options)
  if (!crossing || !isEmptyLoftdActivationRecord(record)) {
    return { record }
  }
  const old = await readLegacyLoftdInstall(legacyLoftdHostView(options, crossing.legacyRemoteHome))
  if (old.state === 'live') {
    return { record: old.record, crossing }
  }
  if (old.state === 'absent') {
    return { record }
  }
  return {
    refusal:
      old.state === 'unreadable'
        ? `The Agent Loft 1.7 install on this host has an unreadable record (${old.reason}), so nothing was moved.`
        : 'The Agent Loft 1.7 install on this host was retired, but no 1.8 record replaced it. Nothing was changed; reconnect to recover it.'
  }
}
