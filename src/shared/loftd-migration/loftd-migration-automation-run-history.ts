/** Finished automation runs travel as one blob; the signed manifest carries only its digest, so run
 * history never bounds the manifest. Format changes require a new capability. */
import type { AutomationRun } from '../automations/history/automation-run'
import type { LoftdMigrationBlobDescriptor } from './loftd-migration-blob-transfer'
import {
  serializeLoftdMigrationValue,
  type LoftdMigrationAutomationRunHistoryRef,
  type LoftdMigrationManifest
} from './loftd-migration-manifest'
import { parseLoftdMigrationCatalogPayload } from './loftd-migration-manifest-validation'
import { requiredRecord } from './loftd-migration-dormant-value-validation'

const LOFTD_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION = 1

/** Canonical, so a re-export of an unchanged source reproduces the journaled digest. */
export function serializeLoftdMigrationAutomationRunHistory(
  runs: readonly AutomationRun[]
): string {
  return serializeLoftdMigrationValue({
    version: LOFTD_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION,
    runs
  })
}

export function loftdMigrationAutomationRunHistoryBlob(
  ref: LoftdMigrationAutomationRunHistoryRef
): LoftdMigrationBlobDescriptor {
  return { blobKind: 'automation-run-history', key: 'migration', ...ref }
}

/** Blobs the manifest itself names; its commit is refused until they are staged. */
export function loftdMigrationManifestBlobs(
  manifest: Pick<LoftdMigrationManifest, 'payload'>
): LoftdMigrationBlobDescriptor[] {
  const ref = manifest.payload.dormantState?.automationRunHistory
  return ref ? [loftdMigrationAutomationRunHistoryBlob(ref)] : []
}

/** The manifest with its runs inline, validated against its own catalog as inline runs would be. */
export function withLoftdMigrationAutomationRunHistory<
  T extends Pick<LoftdMigrationManifest, 'payload'>
>(manifest: T, text: string): T {
  let document: unknown
  try {
    document = JSON.parse(text)
  } catch {
    throw new Error('orcad_migration_automation_run_history_invalid')
  }
  const record = requiredRecord(document, 'orcad_migration_automation_run_history_invalid')
  if (record.version !== LOFTD_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION) {
    throw new Error('orcad_migration_automation_run_history_version_unsupported')
  }
  const { automationRunHistory: _ref, ...dormantState } = manifest.payload.dormantState ?? {}
  return {
    ...manifest,
    payload: parseLoftdMigrationCatalogPayload({
      ...manifest.payload,
      dormantState: { ...dormantState, automationRuns: record.runs }
    })
  }
}
