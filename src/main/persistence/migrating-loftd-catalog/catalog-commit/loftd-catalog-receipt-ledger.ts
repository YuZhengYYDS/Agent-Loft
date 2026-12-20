// Commit receipts remain authoritative indefinitely; abandoned stages expire.
import { MAX_LOFTD_MIGRATION_IMPORT_RECEIPTS } from '../../../../shared/loftd-migration/loftd-migration-manifest-validation'
import type {
  LoftdMigrationImportReceipt,
  LoftdMigrationManifest
} from '../../../../shared/loftd-migration/loftd-migration-manifest'
import { MAX_LOFTD_MIGRATION_EVICTED_RECEIPTS } from '../../../../shared/loftd-migration/loftd-migration-evicted-receipts'
import type { PersistedState } from '../../../../shared/loft-profiles/persisted-state-types'
import type { StoreRuntimeState } from '../../loading-store/store-runtime-state'
import {
  loftdMigrationStagingKey,
  type LoftdMigrationRequestIdentity
} from '../blob-transfer/loftd-migration-staged-file'

// Allow a week for clients that went offline mid-move.
export const LOFTD_MIGRATION_STAGE_TTL_MS = 7 * 24 * 60 * 60 * 1000

export function findLoftdMigrationImportReceipt(
  state: PersistedState,
  manifest: LoftdMigrationManifest
): LoftdMigrationImportReceipt | undefined {
  const receipt = state.loftdMigrationImportReceipts?.find(
    (entry) => entry.migrationId === manifest.migrationId
  )
  if (receipt) {
    return receipt
  }
  const evicted = state.loftdMigrationEvictedReceipts?.find(
    (entry) => entry.migrationId === manifest.migrationId
  )
  // Rebuild the remaining receipt fields from the manifest.
  return evicted
    ? {
        version: manifest.version,
        migrationId: evicted.migrationId,
        manifestSha256: evicted.manifestSha256,
        source: structuredClone(manifest.source),
        importedAt: evicted.importedAt,
        repositoryIds: manifest.payload.repositories.map((repo) => repo.id),
        projectGroupIds: manifest.payload.projectGroups.map((group) => group.id),
        folderWorkspaceIds: manifest.payload.folderWorkspaces.map((workspace) => workspace.id)
      }
    : undefined
}

/** Compact evicted receipts without losing proof of commit. */
export function recordLoftdMigrationImportReceipt(
  state: PersistedState,
  receipt: LoftdMigrationImportReceipt
): void {
  const receipts = [...(state.loftdMigrationImportReceipts ?? []), receipt]
  const overflow = receipts.length - MAX_LOFTD_MIGRATION_IMPORT_RECEIPTS
  if (overflow > 0) {
    state.loftdMigrationEvictedReceipts = [
      ...(state.loftdMigrationEvictedReceipts ?? []),
      ...receipts.slice(0, overflow).map(({ migrationId, manifestSha256, importedAt }) => ({
        migrationId,
        manifestSha256,
        importedAt
      }))
    ].slice(-MAX_LOFTD_MIGRATION_EVICTED_RECEIPTS)
  }
  state.loftdMigrationImportReceipts = receipts.slice(-MAX_LOFTD_MIGRATION_IMPORT_RECEIPTS)
}

export function isLiveLoftdMigrationStage(stagedAt: string, now: number): boolean {
  return now - Date.parse(stagedAt) < LOFTD_MIGRATION_STAGE_TTL_MS
}

export function expireLoftdMigrationStages(state: PersistedState, now: number): boolean {
  const staged = state.loftdMigrationStagedCatalogs ?? []
  const live = staged.filter((entry) => isLiveLoftdMigrationStage(entry.stagedAt, now))
  if (live.length === staged.length) {
    return false
  }
  state.loftdMigrationStagedCatalogs = live
  return true
}

export type LoftdMigrationCommitGenerationRuntime = Pick<
  StoreRuntimeState,
  'writeGeneration' | 'lastDurableWriteGeneration' | 'loftdMigrationCommitWriteGenerations'
>

/** Call right after the commit's `scheduleSave`; `generationBefore` is read just before it. */
export function recordLoftdMigrationCommitWriteGeneration(
  runtime: LoftdMigrationCommitGenerationRuntime,
  migration: LoftdMigrationRequestIdentity,
  generationBefore: number
): void {
  // Suppressed saves never advance generation; only a disk-loaded receipt can prove durability.
  runtime.loftdMigrationCommitWriteGenerations.set(
    loftdMigrationStagingKey(migration),
    runtime.writeGeneration > generationBefore ? runtime.writeGeneration : Number.POSITIVE_INFINITY
  )
}

/** Require disk durability before consuming blobs a restart might need to retry. */
export function isLoftdMigrationCommitDurable(
  runtime: LoftdMigrationCommitGenerationRuntime,
  migration: LoftdMigrationRequestIdentity
): boolean {
  const key = loftdMigrationStagingKey(migration)
  const required = runtime.loftdMigrationCommitWriteGenerations.get(key)
  if (required === undefined) {
    return true
  }
  if (runtime.lastDurableWriteGeneration < required) {
    return false
  }
  runtime.loftdMigrationCommitWriteGenerations.delete(key)
  return true
}
