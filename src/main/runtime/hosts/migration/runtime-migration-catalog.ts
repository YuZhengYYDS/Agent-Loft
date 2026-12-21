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
  LoftdMigrationBlobChunkResult,
  LoftdMigrationBlobDescriptor
} from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import {
  abortStagedLoftdMigrationCatalogByReferenceDurably,
  abortStagedLoftdMigrationCatalogDurably,
  commitStagedLoftdMigrationCatalogDurably,
  getLoftdMigrationCatalogState,
  stageLoftdMigrationCatalogDurably
} from './loftd-migration-catalog-import'
import { LoftRuntimeWithTerminalTurnStops } from '../../terminal/stop/terminal-turn-stop-request'
import type { RuntimeStore } from '../../construction/runtime-store-contract'

type MigrationStoreKey =
  | 'stageLoftdMigrationCatalog'
  | 'commitStagedLoftdMigrationCatalog'
  | 'stageLoftdMigrationSnapshotChunk'
  | 'stageLoftdMigrationBlobChunk'
  | 'abortStagedLoftdMigrationCatalog'
  | 'abortStagedLoftdMigrationCatalogByReference'
  | 'getLoftdMigrationCatalogState'
  | 'flushPendingOrThrowAsync'

export abstract class LoftRuntimeWithMigrationCatalog extends LoftRuntimeWithTerminalTurnStops {
  async stageLoftdMigrationCatalog(
    manifest: LoftdMigrationManifest,
    options: { signal?: AbortSignal } = {}
  ): Promise<LoftdMigrationCatalogState> {
    return stageLoftdMigrationCatalogDurably({
      store: this.requireMigrationStore('stageLoftdMigrationCatalog', 'flushPendingOrThrowAsync'),
      manifest,
      signal: options.signal
    })
  }

  async commitStagedLoftdMigrationCatalog(
    manifest: LoftdMigrationManifest,
    options: {
      signal?: AbortSignal
      expectedBlobs?: readonly LoftdMigrationBlobDescriptor[]
    } = {}
  ): Promise<LoftdMigrationCatalogState> {
    return commitStagedLoftdMigrationCatalogDurably({
      store: this.requireMigrationStore(
        'commitStagedLoftdMigrationCatalog',
        'flushPendingOrThrowAsync'
      ),
      manifest,
      signal: options.signal,
      expectedBlobs: options.expectedBlobs,
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells,
      onDurableCommit: () => {
        this.invalidateResolvedWorktreeCache()
        this.notifyReposChanged()
      }
    })
  }

  stageLoftdMigrationSnapshotChunk(
    request: LoftdMigrationSnapshotChunkRequest
  ): LoftdMigrationSnapshotChunkResult {
    // SAFETY: The virtual Store may differ from the checked Store; preserve its native failure.
    return this.requireMigrationStore('stageLoftdMigrationSnapshotChunk')
      .stageLoftdMigrationSnapshotChunk!(request)
  }

  stageLoftdMigrationBlobChunk(
    request: LoftdMigrationBlobChunkRequest
  ): LoftdMigrationBlobChunkResult {
    // SAFETY: The virtual Store may differ from the checked Store; preserve its native failure.
    return this.requireMigrationStore('stageLoftdMigrationBlobChunk').stageLoftdMigrationBlobChunk!(
      request
    )
  }

  async abortStagedLoftdMigrationCatalog(
    manifest: LoftdMigrationManifest,
    options: { signal?: AbortSignal } = {}
  ): Promise<LoftdMigrationCatalogAbortResult> {
    return abortStagedLoftdMigrationCatalogDurably({
      store: this.requireMigrationStore(
        'abortStagedLoftdMigrationCatalog',
        'flushPendingOrThrowAsync'
      ),
      manifest,
      signal: options.signal
    })
  }

  async abortStagedLoftdMigrationCatalogByReference(
    reference: LoftdMigrationCatalogReference,
    options: { signal?: AbortSignal } = {}
  ): Promise<LoftdMigrationCatalogReferenceAbortResult> {
    return abortStagedLoftdMigrationCatalogByReferenceDurably({
      store: this.requireMigrationStore(
        'abortStagedLoftdMigrationCatalogByReference',
        'flushPendingOrThrowAsync'
      ),
      reference,
      signal: options.signal
    })
  }

  getLoftdMigrationCatalogState(manifest: LoftdMigrationManifest): LoftdMigrationCatalogState {
    return getLoftdMigrationCatalogState({
      store: this.requireMigrationStore('getLoftdMigrationCatalogState'),
      manifest,
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
    })
  }

  /** Install deferred migrated history after host-shell discovery; unanswered inventory retries on the next catalog query. */
  async installPendingLoftdMigrationShellHistory(): Promise<void> {
    const store = this.store
    // Every daemon start calls this; no pending blobs must cost no inventory.
    if (
      !store?.installPendingLoftdMigrationReceivedBlobs ||
      !store.hasPendingLoftdMigrationShellHistory?.()
    ) {
      return
    }
    // Inventory first to find restart-surviving shells; real worktrees preserve their restored orchestration receipts.
    if (
      this.ptyController?.listProcesses &&
      !(await this.refreshPtyWorktreeRecordsWithControllerInventory([
        ...(await this.getResolvedWorktreeMap()).values()
      ]))
    ) {
      console.warn('[loftd-migration] shell history waits: the terminal inventory did not answer')
      return
    }
    store.installPendingLoftdMigrationReceivedBlobs({
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
    })
  }

  override onPtyExit(
    ...args: Parameters<LoftRuntimeWithTerminalTurnStops['onPtyExit']>
  ): ReturnType<LoftRuntimeWithTerminalTurnStops['onPtyExit']> {
    const worktreeId = this.ptysById.get(args[0])?.worktreeId
    const result = super.onPtyExit(...args)
    if (worktreeId) {
      try {
        this.store?.installDeferredLoftdMigrationShellHistory?.(worktreeId, {
          worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
        })
      } catch (error) {
        console.error('[loftd-migration] installing deferred shell history failed:', error)
      }
    }
    return result
  }

  // Migrated history belongs here; same-id SSH twins never write it.
  private readonly migrationWorktreeHasLiveShells = (worktreeId: string): boolean =>
    this.getLivePtyIdsForWorktree(worktreeId, 'every', undefined, { resolvedConnectionId: null })
      .size > 0

  // Check the captured Store, not a potentially different virtual return.
  private requireMigrationStore(...methods: MigrationStoreKey[]): RuntimeStore {
    const store = this.store
    if (!store || methods.some((method) => typeof store[method] !== 'function')) {
      throw new Error('runtime_unavailable')
    }
    return this.requireStore()
  }
}
