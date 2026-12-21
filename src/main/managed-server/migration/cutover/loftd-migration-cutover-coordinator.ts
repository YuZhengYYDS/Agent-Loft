/** Keep source authority until durable destination commit. Verify the fenced export before stage/commit; resolve lost replies by catalog reads and persist journal transitions before returning. Never release a committed destination. */
import type {
  LoftdMigrationCatalogAbortResult,
  LoftdMigrationCatalogReference,
  LoftdMigrationCatalogReferenceAbortResult,
  LoftdMigrationCatalogState,
  LoftdMigrationManifest
} from '../../../../shared/loftd-migration/loftd-migration-manifest'
import type {
  LoftdMigrationSnapshotChunkRequest,
  LoftdMigrationSnapshotChunkResult
} from '../../../../shared/loftd-migration/loftd-migration-scrollback'
import type {
  LoftdMigrationBlobChunkRequest,
  LoftdMigrationBlobChunkResult
} from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import type {
  LoftdMigrationSourceCutover,
  LoftdMigrationSourceCutoverPhase
} from '../../../../shared/loftd-migration/loftd-migration-source-cutover'
import { resolveDurableLoftdCatalogMutation } from './loftd-catalog-durable-mutation'
import { LOFTD_MIGRATION_DESTINATION_UNSUPPORTED } from '../catalog/loftd-migration-request'
import { loftdMigrationRequestFits } from '../catalog/loftd-migration-request-budget'
import { computeLoftdMigrationManifestSha256 } from '../../../loftd/migration/loftd-migration-manifest-digest'
import {
  listLoftdMigrationSourceCutovers,
  writeLoftdMigrationSourceCutover
} from '../../../persistence/migrating-loftd-catalog/cutover-journals/loftd-migration-cutover-journal'
import type { LoftdMigrationSourceCutoverPort } from './loftd-migration-source'
import {
  transferLoftdMigrationSnapshots,
  type LoftdMigrationSnapshotSource
} from '../transfers/loftd-migration-snapshot-coordinator'
import {
  exportedLoftdMigrationBlobSource,
  transferLoftdMigrationBlobs
} from '../transfers/loftd-migration-blob-coordinator'
import type { LoftdMigrationExportedBlob } from '../../../persistence/migrating-loftd-catalog/source/catalog/loftd-migration-manifest-export'
import type { LoftdMigrationPreflightStore } from '../../../ssh/targets/ssh-target-loftd-preflight'
import { sshRelayMigrationCutoverPort } from '../../../ssh/migration-source/loftd-migration-ssh-relay-source'
import type { SshTargetLoftdClaims } from '../../../ssh/targets/ssh-target-loftd-claims'

export type LoftdMigrationDestinationCatalog = {
  readState: (manifest: LoftdMigrationManifest) => Promise<LoftdMigrationCatalogState>
  stage: (manifest: LoftdMigrationManifest) => Promise<LoftdMigrationCatalogState>
  commit: (manifest: LoftdMigrationManifest) => Promise<LoftdMigrationCatalogState>
  abort: (manifest: LoftdMigrationManifest) => Promise<LoftdMigrationCatalogAbortResult>
  /** Use identity-only abort when the journal's full manifest cannot fit a request. */
  abortByReference: (
    manifest: LoftdMigrationCatalogReference
  ) => Promise<LoftdMigrationCatalogReferenceAbortResult>
  stageChunk: (
    request: LoftdMigrationSnapshotChunkRequest
  ) => Promise<LoftdMigrationSnapshotChunkResult>
  /** Read fresh before blobs are sent: each blob kind needs its own capability. */
  readCapabilities: () => Promise<readonly string[]>
  stageBlobChunk: (
    request: LoftdMigrationBlobChunkRequest
  ) => Promise<LoftdMigrationBlobChunkResult>
}

export type LoftdMigrationCutoverContext = {
  userDataPath: string
  store: LoftdMigrationPreflightStore & LoftdMigrationSnapshotSource
  claims: SshTargetLoftdClaims
  destination: LoftdMigrationDestinationCatalog
  /** Rebuild copied stores for each check so concurrent edits remain visible. */
  freshSource?: () => LoftdMigrationPreflightStore
  /** The fenced source; defaults to the relay-era SSH target the journal names. */
  source?: LoftdMigrationSourceCutoverPort
  now?: () => Date
}

function cutoverSource(context: LoftdMigrationCutoverContext): LoftdMigrationSourceCutoverPort {
  return context.source ?? sshRelayMigrationCutoverPort(context)
}

export async function stageLoftdMigrationDestination(
  context: LoftdMigrationCutoverContext,
  migrationId: string
): Promise<LoftdMigrationSourceCutover> {
  let cutover = requireCutover(context.userDataPath, migrationId)
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    return cutover
  }
  const blobs = assertSourceUnchanged(context, cutover)
  const { destination } = context
  const read = await destination.readState(cutover.manifest)
  const state =
    read.state === 'committed'
      ? await confirmDurableCommit(destination, cutover.manifest)
      : await resolveDurableLoftdCatalogMutation(
          () => destination.stage(cutover.manifest),
          () => destination.readState(cutover.manifest),
          (observed) => observed.state !== 'absent'
        )
  cutover = recordObservedState(context, cutover, state)
  if (state.state === 'staged') {
    await transferLoftdMigrationSnapshots({
      source: context.store,
      manifest: cutover.manifest,
      state,
      destination: { readState: destination.readState, stageChunk: destination.stageChunk }
    })
    await transferLoftdMigrationBlobs({
      source: exportedLoftdMigrationBlobSource(blobs),
      manifest: cutover.manifest,
      blobs: blobs.map((blob) => blob.descriptor),
      destination: {
        readCapabilities: destination.readCapabilities,
        readState: destination.readState,
        stageChunk: destination.stageBlobChunk
      }
    })
  }
  return cutover
}

export async function commitLoftdMigrationDestination(
  context: LoftdMigrationCutoverContext,
  migrationId: string
): Promise<LoftdMigrationSourceCutover> {
  const staged = await stageLoftdMigrationDestination(context, migrationId)
  if (staged.phase !== 'destination-staged') {
    return staged
  }
  assertSourceUnchanged(context, staged)
  const { destination } = context
  // A lost commit reply may hide success; catalog read decides the next step.
  const state = await resolveDurableLoftdCatalogMutation(
    () => destination.commit(staged.manifest),
    () => destination.readState(staged.manifest),
    (observed) => observed.state === 'committed'
  )
  if (state.state !== 'committed') {
    throw new Error(`loftd_migration_commit_not_committed:${state.state}`)
  }
  return recordObservedState(context, staged, state)
}

export type LoftdMigrationAbortResult =
  | { outcome: 'released'; evidence: 'catalog-absent' | 'destination-unsupported' }
  | { outcome: 'refused'; code: string; reason: string }

/** Release only on proven destination absence; default drops journal/fence, while delta moves retain the fence. */
export async function abortLoftdMigrationCutover(
  context: LoftdMigrationCutoverContext,
  migrationId: string,
  release: (cutover: LoftdMigrationSourceCutover) => Promise<void> = (cutover) =>
    cutoverSource(context).releaseFence(cutover)
): Promise<LoftdMigrationAbortResult> {
  const cutover = requireCutover(context.userDataPath, migrationId)
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    return committedRefusal()
  }
  const { destination } = context
  // Older journals can hold oversized manifests, and rolled-back builds drop unknown fields from newer manifests;
  // identity-only abort must still release them.
  if (
    !loftdMigrationRequestFits({ manifest: cutover.manifest }) ||
    !manifestDigestMatches(cutover.manifest)
  ) {
    const aborted = await destination.abortByReference(cutover.manifest)
    if (aborted.state === 'committed') {
      return committedRefusal()
    }
    await release(cutover)
    return { outcome: 'released', evidence: 'catalog-absent' }
  }
  let state: LoftdMigrationCatalogState
  try {
    state = await destination.readState(cutover.manifest)
  } catch (error) {
    // Unsupported proves absence only before any stage could have landed.
    if (isDestinationUnsupported(error) && cutover.phase === 'source-fenced') {
      await release(cutover)
      return { outcome: 'released', evidence: 'destination-unsupported' }
    }
    throw error
  }
  if (state.state !== 'committed') {
    state = await abortWithRecovery(destination, cutover.manifest)
  }
  if (state.state === 'committed') {
    recordObservedState(context, cutover, await confirmDurableCommit(destination, cutover.manifest))
    return committedRefusal()
  }
  if (state.state !== 'absent') {
    throw new Error(`loftd_migration_abort_not_absent:${state.state}`)
  }
  await release(cutover)
  return { outcome: 'released', evidence: 'catalog-absent' }
}

/** Committed reads may be unflushed memory; require the idempotent commit acknowledgement to prove durability. */
export async function confirmDurableCommit(
  destination: LoftdMigrationDestinationCatalog,
  manifest: LoftdMigrationManifest
): Promise<LoftdMigrationCatalogState> {
  const state = await destination.commit(manifest)
  if (state.state !== 'committed') {
    throw new Error(`loftd_migration_commit_not_committed:${state.state}`)
  }
  return state
}

function assertSourceUnchanged(
  context: LoftdMigrationCutoverContext,
  cutover: LoftdMigrationSourceCutover
): LoftdMigrationExportedBlob[] {
  return cutoverSource(context).verifyFence(cutover)
}

/** Persist observed state before returning. */
function recordObservedState(
  context: LoftdMigrationCutoverContext,
  cutover: LoftdMigrationSourceCutover,
  state: LoftdMigrationCatalogState
): LoftdMigrationSourceCutover {
  if (state.state === 'absent') {
    throw new Error('loftd_migration_destination_catalog_absent')
  }
  if (
    state.migrationId !== cutover.migrationId ||
    state.manifestSha256 !== cutover.manifestSha256
  ) {
    throw new Error('loftd_migration_destination_state_mismatch')
  }
  if (
    state.state === 'committed' &&
    (state.receipt.migrationId !== cutover.migrationId ||
      state.receipt.manifestSha256 !== cutover.manifestSha256)
  ) {
    throw new Error('loftd_migration_destination_receipt_mismatch')
  }
  const phase: LoftdMigrationSourceCutoverPhase =
    state.state === 'committed' ? 'destination-committed' : 'destination-staged'
  if (phase === cutover.phase) {
    return cutover
  }
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    // Never regress a proven commit.
    return cutover
  }
  const next: LoftdMigrationSourceCutover = {
    ...cutover,
    phase,
    updatedAt: (context.now ?? (() => new Date()))().toISOString()
  }
  writeLoftdMigrationSourceCutover(context.userDataPath, next)
  return next
}

/** Aborts staging; a failed abort is decided by a re-read, never assumed. */
export async function abortWithRecovery(
  destination: LoftdMigrationDestinationCatalog,
  manifest: LoftdMigrationManifest
): Promise<LoftdMigrationCatalogState> {
  try {
    return await destination.abort(manifest)
  } catch (abortError) {
    try {
      const observed = await destination.readState(manifest)
      if (observed.state === 'committed') {
        return observed
      }
      if (observed.state === 'absent') {
        // Absent reads may predate flush; repeat abort to prove durable absence.
        return await destination.abort(manifest)
      }
    } catch {
      // Keep the original failure and fence while abort remains unverifiable.
    }
    throw abortError
  }
}

function requireCutover(userDataPath: string, migrationId: string): LoftdMigrationSourceCutover {
  const cutover = listLoftdMigrationSourceCutovers(userDataPath).find(
    (entry) => entry.migrationId === migrationId
  )
  if (!cutover) {
    throw new Error('loftd_migration_source_cutover_not_found')
  }
  return cutover
}

function committedRefusal(): LoftdMigrationAbortResult {
  return {
    outcome: 'refused',
    code: 'loftd_migration_committed_source_cannot_be_released',
    reason: 'This host’s Agent Loft server already holds this migration; it can only move forward.'
  }
}

function manifestDigestMatches(manifest: LoftdMigrationManifest): boolean {
  const { manifestSha256, ...unsigned } = manifest
  return computeLoftdMigrationManifestSha256(unsigned) === manifestSha256
}

function isDestinationUnsupported(error: unknown): boolean {
  return error instanceof Error && error.message === LOFTD_MIGRATION_DESTINATION_UNSUPPORTED
}
