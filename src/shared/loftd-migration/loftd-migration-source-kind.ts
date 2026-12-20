/** Legacy SSH omits source.kind to preserve signed bytes/digests. Other kinds must set kind and omit sshTargetId:
 * older destinations strip unknown fields, then fail parsing instead of importing a non-SSH source as SSH. */
import type {
  LoftdMigrationLocalWslManifestSource,
  LoftdMigrationManifestSource,
  LoftdMigrationSshManifestSource
} from './loftd-migration-manifest'
import { LOFTD_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY } from '../remote-runtime/protocol/loftd-runtime-capabilities'

export const LOFTD_MIGRATION_SSH_RELAY_SOURCE_KIND = 'ssh-relay' as const

/** Non-SSH kinds and the destination capability that proves a destination parses each one. */
export const LOFTD_MIGRATION_SOURCE_KIND_CAPABILITIES = {
  'local-wsl': LOFTD_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY
} as const

export type LoftdMigrationNonSshSourceKind = keyof typeof LOFTD_MIGRATION_SOURCE_KIND_CAPABILITIES
export type LoftdMigrationSourceKind =
  | typeof LOFTD_MIGRATION_SSH_RELAY_SOURCE_KIND
  | LoftdMigrationNonSshSourceKind

export const LOFTD_MIGRATION_SOURCE_KIND_UNKNOWN = 'orcad_migration_source_kind_unknown'

/** A manifest source as it travels: this build may not know every field a newer peer signed. */
export type LoftdMigrationWireSource = Readonly<Record<string, unknown>>

export function loftdMigrationManifestSourceKind(
  source: LoftdMigrationWireSource
): LoftdMigrationSourceKind {
  if (source.kind === undefined) {
    return LOFTD_MIGRATION_SSH_RELAY_SOURCE_KIND
  }
  // An explicit 'ssh-relay' is refused too: SSH has exactly one encoding, so one digest.
  if (isNonSshSourceKind(source.kind)) {
    return source.kind
  }
  throw new Error(LOFTD_MIGRATION_SOURCE_KIND_UNKNOWN)
}

function isNonSshSourceKind(kind: unknown): kind is LoftdMigrationNonSshSourceKind {
  return typeof kind === 'string' && Object.hasOwn(LOFTD_MIGRATION_SOURCE_KIND_CAPABILITIES, kind)
}

/** The capability a destination must advertise before it may see this source; null for SSH. */
export function requiredLoftdMigrationSourceCapability(
  source: LoftdMigrationWireSource
): string | null {
  const kind = loftdMigrationManifestSourceKind(source)
  return kind === LOFTD_MIGRATION_SSH_RELAY_SOURCE_KIND
    ? null
    : LOFTD_MIGRATION_SOURCE_KIND_CAPABILITIES[kind]
}

export function isLoftdMigrationLocalWslSource(
  source: LoftdMigrationManifestSource
): source is LoftdMigrationLocalWslManifestSource {
  return 'kind' in source && source.kind === 'local-wsl'
}

/** For the SSH conversion's own steps: a WSL manifest reaching them is a bug, never a fallback. */
export function requireLoftdMigrationSshSource(
  source: LoftdMigrationManifestSource
): LoftdMigrationSshManifestSource {
  if (isLoftdMigrationLocalWslSource(source)) {
    throw new Error('orcad_migration_source_not_ssh')
  }
  return source
}
