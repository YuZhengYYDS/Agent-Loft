import { MAX_LOFTD_MIGRATION_STAGED_CATALOGS } from '../../../shared/loftd-migration/loftd-migration-staged-catalog-validation'
import { LOFTD_CATALOG_COMMIT_DOMAINS } from './catalog-commit/loftd-catalog-commit-domains'
import { LOFTD_MIGRATION_MANIFEST_VERSION } from '../../../shared/loftd-migration/loftd-migration-manifest-validation'
import type {
  LoftdMigrationCatalogAbortResult,
  LoftdMigrationCatalogReference,
  LoftdMigrationCatalogReferenceAbortResult,
  LoftdMigrationCatalogState,
  LoftdMigrationImportReceipt,
  LoftdMigrationManifest
} from '../../../shared/loftd-migration/loftd-migration-manifest'
import type {
  LoftdMigrationSnapshotChunkRequest,
  LoftdMigrationSnapshotChunkResult
} from '../../../shared/loftd-migration/loftd-migration-scrollback'
import type {
  LoftdMigrationBlobChunkRequest,
  LoftdMigrationBlobChunkResult,
  LoftdMigrationBlobDescriptor
} from '../../../shared/loftd-migration/loftd-migration-blob-transfer'
import type { RepoLifecycleOperations } from '../loading-store/project-catalog/repo-lifecycle-operations'
import type { StoreRuntimeState } from '../loading-store/store-runtime-state'

import { scheduleSave } from '../loading-store/profile-writing/write-scheduling'
import type { WriteSchedulingOperations } from '../loading-store/profile-writing/write-scheduling'
import {
  applyPreparedLoftdMigrationCatalog,
  assertLoftdMigrationReceiptMatchesManifest,
  assertSameLoftdMigrationManifest,
  prepareLoftdMigrationCatalog,
  type PreparedLoftdMigrationCatalog
} from './catalog-commit/loftd-catalog-records'
import {
  expireLoftdMigrationStages,
  findLoftdMigrationImportReceipt,
  isLiveLoftdMigrationStage,
  recordLoftdMigrationCommitWriteGeneration,
  recordLoftdMigrationImportReceipt,
  type LoftdMigrationCommitGenerationRuntime
} from './catalog-commit/loftd-catalog-receipt-ledger'
import {
  abortLoftdMigrationSnapshots,
  assertLoftdMigrationSnapshotsReady,
  commitLoftdMigrationSnapshots,
  inspectLoftdMigrationSnapshotUploads,
  pruneLoftdMigrationSnapshotStaging,
  stageLoftdMigrationSnapshotChunk
} from './terminal-history/loftd-scrollback-snapshot-transfer'
import {
  abortLoftdMigrationBlobs,
  assertLoftdMigrationBlobSetMatches,
  assertLoftdMigrationBlobsReady,
  commitLoftdMigrationBlobs,
  inspectLoftdMigrationBlobUploads,
  pruneLoftdMigrationBlobStaging,
  stageLoftdMigrationBlobChunk
} from './blob-transfer/loftd-migration-blob-staging'
import { withStagedAutomationRunHistory } from './catalog-commit/loftd-staged-automation-run-history'
import { assertLoftdMigrationBlobContentsValid } from './blob-transfer/loftd-migration-blob-installers'
import {
  abortLoftdMigrationCatalogByReference,
  committedMigrations,
  stagedManifests
} from './catalog-commit/loftd-catalog-reference-abort'

type LoftdCatalogImportRuntime = LoftdMigrationCommitGenerationRuntime &
  Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage' | 'loftdMigrationBlobRoot'>

const loftdCatalogImportContext = Symbol('OrcadCatalogImportPersistence')
type LoftdCatalogImportContext = {
  runtime: LoftdCatalogImportRuntime
  repos: RepoLifecycleOperations
  scheduling: WriteSchedulingOperations
}

// Manifests arrive parsed; the RPC boundary verified the digest over the bytes as sent.

export class LoftdCatalogImportPersistence {
  readonly [loftdCatalogImportContext]: LoftdCatalogImportContext

  constructor(
    runtime: LoftdCatalogImportRuntime,
    repos: RepoLifecycleOperations,
    scheduling: WriteSchedulingOperations
  ) {
    this[loftdCatalogImportContext] = { runtime, repos, scheduling }
  }

  stageLoftdMigrationCatalog(
    manifest: LoftdMigrationManifest,
    options: { now?: () => Date } = {}
  ): LoftdMigrationCatalogState {
    const context = this[loftdCatalogImportContext]
    const now = options.now ?? (() => new Date())
    if (expireLoftdMigrationStages(context.runtime.state, now().getTime())) {
      scheduleSave(context.scheduling, ['orcadMigrationStagedCatalogs'])
    }
    pruneLoftdMigrationSnapshotStaging(
      stagedManifests(context.runtime.state),
      context.runtime.terminalScrollbackSnapshotStorage
    )
    pruneLoftdMigrationBlobStaging(
      stagedManifests(context.runtime.state),
      committedMigrations(context.runtime.state),
      context.runtime.loftdMigrationBlobRoot
    )
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed') {
      return current
    }
    prepareLoftdMigrationCatalog(manifest, context.runtime.state)
    if (current.state === 'staged') {
      return current
    }
    const staged = context.runtime.state.loftdMigrationStagedCatalogs ?? []
    if (staged.length >= MAX_LOFTD_MIGRATION_STAGED_CATALOGS) {
      throw new Error('orcad_migration_staging_capacity_exceeded')
    }
    const stagedAt = now().toISOString()
    context.runtime.state.loftdMigrationStagedCatalogs = [
      ...staged,
      {
        version: LOFTD_MIGRATION_MANIFEST_VERSION,
        manifest: structuredClone(manifest),
        stagedAt
      }
    ]
    scheduleSave(context.scheduling, ['orcadMigrationStagedCatalogs'])
    return stagedCatalogState(manifest, stagedAt, context.runtime)
  }

  stageLoftdMigrationSnapshotChunk(
    request: LoftdMigrationSnapshotChunkRequest
  ): LoftdMigrationSnapshotChunkResult {
    const context = this[loftdCatalogImportContext]
    return stageLoftdMigrationSnapshotChunk({
      stagedManifest:
        stagedManifests(context.runtime.state).find(
          (manifest) => manifest.migrationId === request.migrationId
        ) ?? null,
      storage: context.runtime.terminalScrollbackSnapshotStorage,
      request
    })
  }

  stageLoftdMigrationBlobChunk(
    request: LoftdMigrationBlobChunkRequest
  ): LoftdMigrationBlobChunkResult {
    const context = this[loftdCatalogImportContext]
    return stageLoftdMigrationBlobChunk({
      stagedManifest:
        stagedManifests(context.runtime.state).find(
          (manifest) => manifest.migrationId === request.migrationId
        ) ?? null,
      root: context.runtime.loftdMigrationBlobRoot,
      request
    })
  }

  /** Omitted expectedBlobs preserves older senders' commit behavior. */
  commitStagedLoftdMigrationCatalog(
    manifest: LoftdMigrationManifest,
    options: { now?: () => Date; expectedBlobs?: readonly LoftdMigrationBlobDescriptor[] } = {}
  ): LoftdMigrationCatalogState {
    const context = this[loftdCatalogImportContext]
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed') {
      return current
    }
    if (current.state !== 'staged') {
      throw new Error('orcad_migration_catalog_not_staged')
    }
    const blobRoot = context.runtime.loftdMigrationBlobRoot
    assertLoftdMigrationSnapshotsReady(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    if (options.expectedBlobs) {
      assertLoftdMigrationBlobSetMatches(manifest, blobRoot, options.expectedBlobs)
    }
    assertLoftdMigrationBlobsReady(manifest, blobRoot)
    assertLoftdMigrationBlobContentsValid(manifest, blobRoot)
    const prepared = prepareLoftdMigrationCatalog(
      withStagedAutomationRunHistory(manifest, blobRoot),
      context.runtime.state
    )
    commitLoftdMigrationSnapshots(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    commitLoftdMigrationBlobs(manifest, blobRoot)
    const receipt = commitPreparedCatalog(context, manifest, prepared, options.now)
    const generationBefore = context.runtime.writeGeneration
    scheduleSave(context.scheduling, LOFTD_CATALOG_COMMIT_DOMAINS)
    recordLoftdMigrationCommitWriteGeneration(context.runtime, manifest, generationBefore)
    return committedCatalogState(receipt)
  }

  abortStagedLoftdMigrationCatalog(
    manifest: LoftdMigrationManifest
  ): LoftdMigrationCatalogAbortResult {
    const context = this[loftdCatalogImportContext]
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed' || current.state === 'absent') {
      return { ...current, aborted: false }
    }
    // Staged rows are dormant and unreferenced outside this stage.
    context.runtime.state.loftdMigrationStagedCatalogs = (
      context.runtime.state.loftdMigrationStagedCatalogs ?? []
    ).filter((entry) => entry.manifest.migrationId !== manifest.migrationId)
    abortLoftdMigrationSnapshots(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    abortLoftdMigrationBlobs(manifest, context.runtime.loftdMigrationBlobRoot)
    scheduleSave(context.scheduling, ['orcadMigrationStagedCatalogs'])
    return { ...absentCatalogState(manifest), aborted: true }
  }

  /** Use the stored manifest when the source cannot send one. */
  abortStagedLoftdMigrationCatalogByReference(
    reference: LoftdMigrationCatalogReference
  ): LoftdMigrationCatalogReferenceAbortResult {
    return abortLoftdMigrationCatalogByReference(
      this[loftdCatalogImportContext].runtime.state,
      reference,
      (manifest) => this.abortStagedLoftdMigrationCatalog(manifest)
    )
  }

  getLoftdMigrationCatalogState(manifest: LoftdMigrationManifest): LoftdMigrationCatalogState {
    const context = this[loftdCatalogImportContext]
    return migrationCatalogState(context.runtime, manifest)
  }

  hasStagedLoftdMigrationCatalog(now: number = Date.now()): boolean {
    return (this[loftdCatalogImportContext].runtime.state.loftdMigrationStagedCatalogs ?? []).some(
      (entry) => isLiveLoftdMigrationStage(entry.stagedAt, now)
    )
  }
}

function commitPreparedCatalog(
  context: LoftdCatalogImportContext,
  manifest: LoftdMigrationManifest,
  prepared: PreparedLoftdMigrationCatalog,
  now?: () => Date
): LoftdMigrationImportReceipt {
  applyPreparedLoftdMigrationCatalog(prepared, context.runtime.state, context.repos)
  const receipt: LoftdMigrationImportReceipt = {
    version: LOFTD_MIGRATION_MANIFEST_VERSION,
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256,
    source: structuredClone(manifest.source),
    importedAt: (now ?? (() => new Date()))().toISOString(),
    repositoryIds: prepared.repositories.map((repo) => repo.id),
    projectGroupIds: prepared.projectGroups.map((group) => group.id),
    folderWorkspaceIds: prepared.folderWorkspaces.map((workspace) => workspace.id)
  }
  context.runtime.state.loftdMigrationStagedCatalogs = (
    context.runtime.state.loftdMigrationStagedCatalogs ?? []
  ).filter((entry) => entry.manifest.migrationId !== manifest.migrationId)
  recordLoftdMigrationImportReceipt(context.runtime.state, receipt)
  return receipt
}

function migrationCatalogState(
  runtime: LoftdCatalogImportRuntime,
  manifest: LoftdMigrationManifest
): LoftdMigrationCatalogState {
  const { state } = runtime
  const receipt = findLoftdMigrationImportReceipt(state, manifest)
  if (receipt) {
    assertCommittedReceipt(receipt, manifest)
    return committedCatalogState(receipt)
  }
  const staged = state.loftdMigrationStagedCatalogs?.find(
    (entry) => entry.manifest.migrationId === manifest.migrationId
  )
  if (!staged) {
    return absentCatalogState(manifest)
  }
  assertSameLoftdMigrationManifest(staged.manifest, manifest)
  return stagedCatalogState(manifest, staged.stagedAt, runtime)
}

// A committed receipt stays authoritative even after live rows and snapshots change.
function assertCommittedReceipt(
  receipt: LoftdMigrationImportReceipt,
  manifest: LoftdMigrationManifest
): void {
  if (receipt.manifestSha256 !== manifest.manifestSha256) {
    throw new Error('orcad_migration_id_reused_with_different_manifest')
  }
  assertLoftdMigrationReceiptMatchesManifest(receipt, manifest)
}

function absentCatalogState(manifest: LoftdMigrationManifest): LoftdMigrationCatalogState {
  return {
    state: 'absent',
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256
  }
}

function stagedCatalogState(
  manifest: LoftdMigrationManifest,
  stagedAt: string,
  runtime: LoftdCatalogImportRuntime
): LoftdMigrationCatalogState {
  const snapshotUploads = inspectLoftdMigrationSnapshotUploads(
    manifest,
    runtime.terminalScrollbackSnapshotStorage
  )
  // Omit absent uploads to preserve older hosts' response shape.
  const blobUploads = inspectLoftdMigrationBlobUploads(manifest, runtime.loftdMigrationBlobRoot)
  return {
    state: 'staged',
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256,
    stagedAt,
    ...(snapshotUploads ? { snapshotUploads } : {}),
    ...(blobUploads ? { blobUploads } : {})
  }
}

function committedCatalogState(receipt: LoftdMigrationImportReceipt): LoftdMigrationCatalogState {
  return {
    state: 'committed',
    migrationId: receipt.migrationId,
    manifestSha256: receipt.manifestSha256,
    receipt: structuredClone(receipt)
  }
}
