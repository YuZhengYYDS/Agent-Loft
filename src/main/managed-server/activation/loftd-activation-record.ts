// Keep activation identity, rollback target and state snapshot outside version directories so GC cannot erase recovery metadata.
import { LOFT_HOST_INSTALL_NAMES } from '../../../shared/loft-persisted-names'
import {
  remoteInstallDirName,
  remoteInstallVersionDirRegex,
  ORCAD_INSTALL_MODEL
} from '../install/remote-install-model'
import { LEGACY_PERSISTED_PROPERTY_KEYS } from '../../../shared/legacy/orca-persisted-names'
import { withCurrentPersistedKeys } from '../../../shared/loft-property-keys'

export const LOFTD_ACTIVATION_FILENAME = LOFT_HOST_INSTALL_NAMES.activationRecord
export const ORCAD_ACTIVATION_SCHEMA_VERSION = 1

export const LOFTD_STATE_SNAPSHOT_DIR = LOFT_HOST_INSTALL_NAMES.stateSnapshots

export type LoftdStateSnapshot = {
  dirName: string
  /** Activation this snapshot precedes. */
  takenBeforeVersion: string
  /** Build that produced this state and can read it during rollback. */
  readableByVersion: string | null
  takenAt: string
}

export type LoftdActivationRecord = {
  schemaVersion: typeof ORCAD_ACTIVATION_SCHEMA_VERSION
  /** Content-hashed install version; null before activation or after decommission. */
  active: string | null
  /** Rollback target, pinned against GC. */
  previous: string | null
  activatedAt: string | null
  snapshot: LoftdStateSnapshot | null
  /** Optional app provenance; older builds omit it, so mixed-version readers must tolerate absence. */
  activeAppVersion?: string
  previousAppVersion?: string
  /** Explicit rollback suppresses reconnect auto-reactivation of this build. */
  rolledBackFrom?: string
  /** The base tarball a first standalone cutover replaced; `previous` is null for it. */
  previousBase?: LoftdBaseIdentity
}

export type LoftdBaseIdentity = { loftdVersion: string; buildHash: string }

export function emptyLoftdActivationRecord(): LoftdActivationRecord {
  return {
    schemaVersion: ORCAD_ACTIVATION_SCHEMA_VERSION,
    active: null,
    previous: null,
    activatedAt: null,
    snapshot: null
  }
}

/** Distinguish absent from unreadable so older clients cannot deploy over records they cannot interpret. */
export type LoftdActivationReadResult =
  | { state: 'absent' }
  | { state: 'ok'; record: LoftdActivationRecord }
  | { state: 'unreadable'; reason: string }

export function parseLoftdActivationRecord(raw: string | null): LoftdActivationReadResult {
  if (raw === null || raw.trim() === '') {
    return { state: 'absent' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch (error) {
    return {
      state: 'unreadable',
      reason: `activation record is not JSON: ${error instanceof Error ? error.message : String(error)}`
    }
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return { state: 'unreadable', reason: 'activation record is not an object' }
  }
  const record = parsed as Partial<LoftdActivationRecord>
  if (record.schemaVersion !== ORCAD_ACTIVATION_SCHEMA_VERSION) {
    return {
      state: 'unreadable',
      reason:
        `activation record schemaVersion ${String(record.schemaVersion)} is not ` +
        `${ORCAD_ACTIVATION_SCHEMA_VERSION}; this client cannot safely interpret it`
    }
  }
  return {
    state: 'ok',
    record: {
      schemaVersion: ORCAD_ACTIVATION_SCHEMA_VERSION,
      active: typeof record.active === 'string' ? record.active : null,
      previous: typeof record.previous === 'string' ? record.previous : null,
      activatedAt: typeof record.activatedAt === 'string' ? record.activatedAt : null,
      snapshot: parseSnapshot(record.snapshot),
      ...(typeof record.activeAppVersion === 'string'
        ? { activeAppVersion: record.activeAppVersion }
        : {}),
      ...(typeof record.previousAppVersion === 'string'
        ? { previousAppVersion: record.previousAppVersion }
        : {}),
      ...(typeof record.rolledBackFrom === 'string'
        ? { rolledBackFrom: record.rolledBackFrom }
        : {}),
      ...parsePreviousBase(record.previousBase)
    }
  }
}

function parsePreviousBase(value: unknown): Pick<LoftdActivationRecord, 'previousBase'> {
  if (typeof value !== 'object' || value === null) {
    return {}
  }
  // Read-both: a 1.7.x build wrote this host file with its key.
  const { loftdVersion, buildHash }: Partial<Record<keyof LoftdBaseIdentity, unknown>> =
    withCurrentPersistedKeys(value)
  return typeof loftdVersion === 'string' && typeof buildHash === 'string'
    ? { previousBase: { loftdVersion, buildHash } }
    : {}
}

/** Boot reads the record strictly: a blank file or an `active` that is neither a version nor null is damage, never "nothing active". */
export function parseLoftdActivationRecordStrict(raw: string): LoftdActivationReadResult {
  if (raw.trim() === '') {
    return { state: 'unreadable', reason: 'activation record is empty' }
  }
  const parsed = parseLoftdActivationRecord(raw)
  if (parsed.state !== 'ok') {
    return parsed
  }
  const written: { active?: unknown } = JSON.parse(raw)
  const { active } = written
  return active === null ||
    (typeof active === 'string' &&
      remoteInstallVersionDirRegex(ORCAD_INSTALL_MODEL).test(
        remoteInstallDirName(ORCAD_INSTALL_MODEL, active)
      ))
    ? parsed
    : { state: 'unreadable', reason: 'activation record `active` is neither a version nor null' }
}

function parseSnapshot(value: unknown): LoftdStateSnapshot | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const snapshot = value as Partial<LoftdStateSnapshot>
  if (typeof snapshot.dirName !== 'string' || typeof snapshot.takenBeforeVersion !== 'string') {
    return null
  }
  return {
    dirName: snapshot.dirName,
    takenBeforeVersion: snapshot.takenBeforeVersion,
    readableByVersion:
      typeof snapshot.readableByVersion === 'string' ? snapshot.readableByVersion : null,
    takenAt: typeof snapshot.takenAt === 'string' ? snapshot.takenAt : ''
  }
}

/** Omit advisory fields dropped by older peers so their journals still match the committed core record. */
export function coreLoftdActivationRecord(record: LoftdActivationRecord): LoftdActivationRecord {
  const {
    activeAppVersion: _app,
    previousAppVersion: _prev,
    rolledBackFrom: _held,
    previousBase: _base,
    ...core
  } = record
  return core
}

/** Writes `previousBase` with the 1.7.x key until 1.9.0: a rollback to 1.7.x still reads it. */
export function withLegacyBaseKey(key: string, value: unknown): unknown {
  if (key !== 'previousBase' || typeof value !== 'object' || value === null) {
    return value
  }
  const { loftdVersion, ...rest } = value as LoftdBaseIdentity
  return { [LEGACY_PERSISTED_PROPERTY_KEYS.loftdVersion]: loftdVersion, ...rest }
}

export function serializeLoftdActivationRecord(record: LoftdActivationRecord): string {
  return `${JSON.stringify(record, withLegacyBaseKey, 2)}\n`
}

export function withActivatedVersion(
  record: LoftdActivationRecord,
  version: string,
  snapshot: LoftdStateSnapshot | null,
  now: Date,
  appVersion?: string,
  /** Standalone first cutover only: the base tarball this activation replaces. */
  replacedBase?: LoftdBaseIdentity
): LoftdActivationRecord {
  const same = record.active === version
  const previousBase = same ? record.previousBase : replacedBase
  // A decommissioned record can retain app provenance without naming an active predecessor.
  const previousAppVersion = same
    ? record.previousAppVersion
    : record.active
      ? record.activeAppVersion
      : undefined
  return {
    schemaVersion: ORCAD_ACTIVATION_SCHEMA_VERSION,
    active: version,
    // Re-activating identical bytes must preserve the existing rollback target.
    previous: same ? record.previous : record.active,
    activatedAt: now.toISOString(),
    snapshot: same ? record.snapshot : snapshot,
    ...(appVersion ? { activeAppVersion: appVersion } : {}),
    ...(previousAppVersion ? { previousAppVersion } : {}),
    ...(previousBase ? { previousBase } : {})
  }
}

export function withRolledBackVersion(
  record: LoftdActivationRecord,
  now: Date
): LoftdActivationRecord {
  return {
    schemaVersion: ORCAD_ACTIVATION_SCHEMA_VERSION,
    active: record.previous,
    // Rolling back must not offer the failed build as the next rollback target.
    previous: null,
    activatedAt: now.toISOString(),
    // Restoring consumes the snapshot taken before the outgoing build ran.
    snapshot: null,
    ...(record.previousAppVersion ? { activeAppVersion: record.previousAppVersion } : {}),
    ...(record.active ? { rolledBackFrom: record.active } : {})
  }
}

export function withDeactivatedVersion(record: LoftdActivationRecord): LoftdActivationRecord {
  return {
    schemaVersion: ORCAD_ACTIVATION_SCHEMA_VERSION,
    active: null,
    // Pin the stopped build for redeploy and any daemon still using its entry.
    previous: record.active,
    activatedAt: null,
    snapshot: null
  }
}

/** Commit-only provenance; never journal it because released peers compare core-only stop records byte for byte. */
export function withDeactivatedVersionCommitted(
  record: LoftdActivationRecord
): LoftdActivationRecord {
  return {
    ...withDeactivatedVersion(record),
    // Newer state may survive decommission; preserve provenance so older planners still refuse it.
    ...(record.activeAppVersion ? { activeAppVersion: record.activeAppVersion } : {}),
    ...(record.rolledBackFrom ? { rolledBackFrom: record.rolledBackFrom } : {})
  }
}

/** Pin rollback bytes and any outgoing bundle still serving a live daemon. */
export function loftdGcPinnedDirNames(
  record: LoftdActivationRecord,
  daemonEntryVersion?: string | null
): string[] {
  return loftdInstallDirNames([record.active, record.previous, daemonEntryVersion])
}

export function loftdInstallDirNames(versions: readonly (string | null | undefined)[]): string[] {
  const named = versions.filter((v): v is string => typeof v === 'string' && v.length > 0)
  return [...new Set(named)].map((version) => remoteInstallDirName(ORCAD_INSTALL_MODEL, version))
}
