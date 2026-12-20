import {
  loftdMigrationAutomationRunHistoryBlob,
  withLoftdMigrationAutomationRunHistory
} from '../../../../shared/loftd-migration/loftd-migration-automation-run-history'
import type { LoftdMigrationManifest } from '../../../../shared/loftd-migration/loftd-migration-manifest'
import { readLoftdMigrationBlob } from '../blob-transfer/loftd-migration-blob-staging'

/** The manifest signs the history's digest, so its rows import with the catalog or not at all. */
export function withStagedAutomationRunHistory(
  manifest: LoftdMigrationManifest,
  blobRoot: string
): LoftdMigrationManifest {
  const ref = manifest.payload.dormantState?.automationRunHistory
  if (!ref) {
    return manifest
  }
  const descriptor = loftdMigrationAutomationRunHistoryBlob(ref)
  return withLoftdMigrationAutomationRunHistory(
    manifest,
    readLoftdMigrationBlob(manifest, blobRoot, descriptor).toString('utf8')
  )
}
