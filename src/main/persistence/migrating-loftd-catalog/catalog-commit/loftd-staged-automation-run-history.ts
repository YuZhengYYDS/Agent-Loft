import {
  orcadMigrationAutomationRunHistoryBlob,
  withOrcadMigrationAutomationRunHistory
} from '../../../../shared/loftd-migration/loftd-migration-automation-run-history'
import type { OrcadMigrationManifest } from '../../../../shared/loftd-migration/loftd-migration-manifest'
import { readOrcadMigrationBlob } from '../blob-transfer/loftd-migration-blob-staging'

/** The manifest signs the history's digest, so its rows import with the catalog or not at all. */
export function withStagedAutomationRunHistory(
  manifest: OrcadMigrationManifest,
  blobRoot: string
): OrcadMigrationManifest {
  const ref = manifest.payload.dormantState?.automationRunHistory
  if (!ref) {
    return manifest
  }
  const descriptor = orcadMigrationAutomationRunHistoryBlob(ref)
  return withOrcadMigrationAutomationRunHistory(
    manifest,
    readOrcadMigrationBlob(manifest, blobRoot, descriptor).toString('utf8')
  )
}
