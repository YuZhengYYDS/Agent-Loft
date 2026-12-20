import { createHash } from 'node:crypto'
import {
  loftdMigrationManifestHashInput,
  serializeLoftdMigrationValue,
  type LoftdMigrationManifest
} from '../../../shared/loftd-migration/loftd-migration-manifest'

export function computeLoftdMigrationManifestSha256(
  manifest: Omit<LoftdMigrationManifest, 'manifestSha256'>
): string {
  return createHash('sha256').update(loftdMigrationManifestHashInput(manifest)).digest('hex')
}

/** Hash the received manifest: unknown fields from newer peers are part of its signature. */
export function assertLoftdMigrationManifestDigest(manifest: unknown): void {
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    throw new Error('loftd_migration_manifest_invalid')
  }
  const unsigned = Object.fromEntries(
    Object.entries(manifest).filter(([key]) => key !== 'manifestSha256')
  )
  const digest = createHash('sha256').update(serializeLoftdMigrationValue(unsigned)).digest('hex')
  if (!('manifestSha256' in manifest) || digest !== manifest.manifestSha256) {
    throw new Error('loftd_migration_manifest_digest_mismatch')
  }
}
