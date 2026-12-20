import type {
  LoftdMigrationCatalogAbortResult,
  LoftdMigrationCatalogReference,
  LoftdMigrationCatalogReferenceAbortResult,
  LoftdMigrationCatalogState,
  LoftdMigrationManifest
} from '../../../../shared/loftd-migration/loftd-migration-manifest'
import type { LoftdMigrationBlobDescriptor } from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import type { Store } from '../../../persistence/loading-store/store'

/** A moved history waits while a shell runs in its worktree: that shell would overwrite it. */
type WorktreeHasLiveShells = (worktreeId: string) => boolean

type LoftdMigrationCatalogFlushStore = Partial<Pick<Store, 'flushPendingOrThrowAsync'>>
type LoftdMigrationCatalogStageStore = LoftdMigrationCatalogFlushStore &
  Partial<Pick<Store, 'stageLoftdMigrationCatalog'>>
type LoftdMigrationCatalogCommitStore = LoftdMigrationCatalogFlushStore &
  Partial<Pick<Store, 'commitStagedLoftdMigrationCatalog' | 'installLoftdMigrationReceivedBlobs'>>
type LoftdMigrationCatalogAbortStore = LoftdMigrationCatalogFlushStore &
  Partial<Pick<Store, 'abortStagedLoftdMigrationCatalog'>>
type LoftdMigrationCatalogAbortByReferenceStore = LoftdMigrationCatalogFlushStore &
  Partial<Pick<Store, 'abortStagedLoftdMigrationCatalogByReference'>>

export async function stageLoftdMigrationCatalogDurably(args: {
  store: LoftdMigrationCatalogStageStore
  manifest: LoftdMigrationManifest
  signal?: AbortSignal
}): Promise<LoftdMigrationCatalogState> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.stageLoftdMigrationCatalog!(args.manifest)
  await flushMigrationState(args.store, args.signal)
  return result
}

export async function commitStagedLoftdMigrationCatalogDurably(args: {
  store: LoftdMigrationCatalogCommitStore
  manifest: LoftdMigrationManifest
  signal?: AbortSignal
  expectedBlobs?: readonly LoftdMigrationBlobDescriptor[]
  onDurableCommit: () => void
  worktreeHasLiveShells?: WorktreeHasLiveShells
}): Promise<LoftdMigrationCatalogState> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.commitStagedLoftdMigrationCatalog!(
    args.manifest,
    args.expectedBlobs ? { expectedBlobs: args.expectedBlobs } : {}
  )
  await flushMigrationState(args.store, args.signal)
  args.onDurableCommit()
  installReceivedBlobs(args.store, args.manifest, args.worktreeHasLiveShells)
  return result
}

/** After the durable commit, on its retries and state queries; the store load retries too. */
function installReceivedBlobs(
  store: Partial<Pick<Store, 'installLoftdMigrationReceivedBlobs'>>,
  manifest: LoftdMigrationManifest,
  worktreeHasLiveShells: WorktreeHasLiveShells | undefined
): void {
  try {
    store.installLoftdMigrationReceivedBlobs?.(manifest, { worktreeHasLiveShells })
  } catch (error) {
    // The catalog is committed; a failed install keeps its blob for the next retry.
    console.error('[orcad-migration] installing received blobs failed:', error)
  }
}

export async function abortStagedLoftdMigrationCatalogDurably(args: {
  store: LoftdMigrationCatalogAbortStore
  manifest: LoftdMigrationManifest
  signal?: AbortSignal
}): Promise<LoftdMigrationCatalogAbortResult> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.abortStagedLoftdMigrationCatalog!(args.manifest)
  // An already-absent retry may follow an in-memory abort whose flush failed.
  if (result.state === 'absent') {
    await flushMigrationState(args.store, args.signal)
    return { ...result, durableAbsent: true }
  }
  return result
}

export async function abortStagedLoftdMigrationCatalogByReferenceDurably(args: {
  store: LoftdMigrationCatalogAbortByReferenceStore
  reference: LoftdMigrationCatalogReference
  signal?: AbortSignal
}): Promise<LoftdMigrationCatalogReferenceAbortResult> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.abortStagedLoftdMigrationCatalogByReference!(args.reference)
  await flushMigrationState(args.store, args.signal)
  // Either answer is flushed first, so a source that cannot re-send the manifest may act on it.
  return result.state === 'absent'
    ? { ...result, durableAbsent: true }
    : { ...result, durableCommitted: true }
}

export function getLoftdMigrationCatalogState(args: {
  store: Partial<
    Pick<Store, 'getLoftdMigrationCatalogState' | 'installLoftdMigrationReceivedBlobs'>
  >
  manifest: LoftdMigrationManifest
  worktreeHasLiveShells?: WorktreeHasLiveShells
}): LoftdMigrationCatalogState {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.getLoftdMigrationCatalogState!(args.manifest)
  if (result.state === 'committed') {
    installReceivedBlobs(args.store, args.manifest, args.worktreeHasLiveShells)
  }
  return result
}

function flushMigrationState(
  store: LoftdMigrationCatalogFlushStore,
  signal?: AbortSignal
): Promise<void> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  return store.flushPendingOrThrowAsync!({
    signal,
    drainToStableGeneration: false
  })
}
