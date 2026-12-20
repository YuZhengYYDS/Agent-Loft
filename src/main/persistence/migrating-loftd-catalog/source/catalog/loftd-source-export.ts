// Export copies of relay-hosted SSH state without mutating source rows.
import {
  LOFTD_MIGRATION_SCROLLBACK_CHUNK_BYTES,
  type LoftdMigrationTerminalScrollbackSnapshot
} from '../../../../../shared/loftd-migration/loftd-migration-scrollback'
import type {
  LoftdMigrationCatalogPayload,
  LoftdMigrationDormantStatePayload,
  LoftdMigrationManifest,
  LoftdMigrationManifestSource
} from '../../../../../shared/loftd-migration/loftd-migration-manifest'
import { assertLoftdMigrationManifestDigest } from '../../../../loftd/migration/loftd-migration-manifest-digest'
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import {
  collectLoftdMigrationUntransferredDependencyCensus,
  type LoftdMigrationSourceDependencyCensus
} from '../sessions/loftd-source-dependency-census'
import {
  collectLoftdMigrationSourceDormantState,
  type LoftdMigrationSourceDormantInspection
} from '../dormancy/loftd-source-dormant-state'
import { readLoftdMigrationSourceScrollbackChunk } from '../scrollback/loftd-source-scrollback-state'
import {
  createLoftdMigrationDeltaView,
  type LoftdMigrationDeltaView
} from './loftd-source-delta-view'
import { syncLoftdMigrationScrollbackRetention } from '../scrollback/loftd-source-scrollback-retention'
import { createLoftdMigrationLeaveBehindView } from './loftd-source-leave-behind-view'
import {
  collectLoftdMigrationSourceDrafts,
  type LoftdMigrationSourceDrafts
} from '../worktrees/loftd-source-draft-rename'

type LoftdSourceExportRuntime = Pick<
  StoreRuntimeState,
  'state' | 'terminalScrollbackSnapshotStorage' | 'retainedScrollbackRefsByMigrationId'
>

const loftdSourceExportContext = Symbol('OrcadSourceExportPersistence')

export class LoftdSourceExportPersistence {
  readonly [loftdSourceExportContext]: LoftdSourceExportRuntime

  constructor(runtime: LoftdSourceExportRuntime) {
    this[loftdSourceExportContext] = runtime
  }

  collectLoftdMigrationSourceDormantState(
    source: LoftdMigrationManifestSource,
    catalog: LoftdMigrationCatalogPayload,
    destinationEnvironmentId?: string
  ): LoftdMigrationDormantStatePayload {
    const runtime = this[loftdSourceExportContext]
    return collectLoftdMigrationSourceDormantState(
      runtime.state,
      source,
      catalog,
      runtime.terminalScrollbackSnapshotStorage,
      destinationEnvironmentId
    ).payload
  }

  /** The export plus what it could not carry, for a move that must refuse rather than drop rows. */
  inspectLoftdMigrationSourceDormantState(
    source: LoftdMigrationManifestSource,
    catalog: LoftdMigrationCatalogPayload,
    destinationEnvironmentId?: string,
    daemonHistoryLeaf?: (tabId: string, leafId: string) => boolean
  ): LoftdMigrationSourceDormantInspection {
    const runtime = this[loftdSourceExportContext]
    return collectLoftdMigrationSourceDormantState(
      runtime.state,
      source,
      catalog,
      runtime.terminalScrollbackSnapshotStorage,
      destinationEnvironmentId,
      daemonHistoryLeaf
    )
  }

  collectLoftdMigrationSourceDrafts(manifest: LoftdMigrationManifest): LoftdMigrationSourceDrafts {
    return collectLoftdMigrationSourceDrafts(this[loftdSourceExportContext].state, manifest)
  }

  createLoftdMigrationDeltaView(moved: LoftdMigrationManifest): LoftdMigrationDeltaView {
    return createLoftdMigrationDeltaView(this[loftdSourceExportContext], moved)
  }

  /** Preview "Move anyway" without recording consent. */
  createLoftdMigrationLeaveBehindView(targetId: string): LoftdMigrationDeltaView {
    return createLoftdMigrationLeaveBehindView(this[loftdSourceExportContext], targetId)
  }

  inspectLoftdMigrationUntransferredDependencies(
    manifest: LoftdMigrationManifest
  ): LoftdMigrationSourceDependencyCensus {
    const runtime = this[loftdSourceExportContext]
    return collectLoftdMigrationUntransferredDependencyCensus(
      runtime.state,
      manifest,
      runtime.terminalScrollbackSnapshotStorage
    )
  }

  /** Retain unfinished migrations' snapshots even if their tabs close. */
  syncLoftdMigrationScrollbackRetention(pending: readonly LoftdMigrationManifest[]): void {
    syncLoftdMigrationScrollbackRetention(this[loftdSourceExportContext], pending)
  }

  /** Verify snapshot bytes against the signed manifest so changed buffers cannot be transferred. */
  readLoftdMigrationSourceSnapshotChunk(
    manifest: LoftdMigrationManifest,
    ref: string,
    offset: number
  ): { bytesBase64: string; totalBytes: number; eof: boolean } {
    assertLoftdMigrationManifestDigest(manifest)
    const descriptor: LoftdMigrationTerminalScrollbackSnapshot | undefined =
      manifest.payload.dormantState?.terminalScrollbackSnapshots?.find((entry) => entry.ref === ref)
    if (!descriptor) {
      throw new Error('orcad_migration_source_snapshot_unknown')
    }
    const runtime = this[loftdSourceExportContext]
    return readLoftdMigrationSourceScrollbackChunk({
      state: runtime.state,
      descriptor,
      retained: [...runtime.retainedScrollbackRefsByMigrationId.values()].some((refs) =>
        refs.has(ref)
      ),
      offset,
      length: LOFTD_MIGRATION_SCROLLBACK_CHUNK_BYTES,
      storage: runtime.terminalScrollbackSnapshotStorage
    })
  }
}
