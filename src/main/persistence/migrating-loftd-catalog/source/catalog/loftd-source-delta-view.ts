// Export only additions from older builds by subtracting prior migrations from a profile copy.
import type {
  LoftdMigrationCatalogPayload,
  LoftdMigrationDormantStatePayload,
  LoftdMigrationManifest,
  LoftdMigrationManifestSource
} from '../../../../../shared/loftd-migration/loftd-migration-manifest'
import type { FolderWorkspace } from '../../../../../shared/folder-workspaces/folder-workspace-types'
import type { ProjectGroup } from '../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import { subtractLoftdSourceCatalogState } from './loftd-source-catalog-subtraction'
import {
  collectLoftdMigrationUntransferredDependencyCensus,
  type LoftdMigrationSourceDependencyCensus
} from '../sessions/loftd-source-dependency-census'
import { subtractLoftdMigrationSourceDormantState } from '../dormancy/loftd-source-dormant-subtraction'
import { collectLoftdMigrationSourceDormantState } from '../dormancy/loftd-source-dormant-state'
import { subtractLoftdMigrationScopeWorkspaceSession } from '../sessions/loftd-source-workspace-session-subtraction'

export type LoftdMigrationDeltaView = {
  getRepos: () => Repo[]
  getFolderWorkspaces: () => FolderWorkspace[]
  getProjectGroups: () => ProjectGroup[]
  collectLoftdMigrationSourceDormantState: (
    source: LoftdMigrationManifestSource,
    catalog: LoftdMigrationCatalogPayload,
    destinationEnvironmentId?: string
  ) => LoftdMigrationDormantStatePayload
  inspectLoftdMigrationUntransferredDependencies: (
    manifest: LoftdMigrationManifest
  ) => LoftdMigrationSourceDependencyCensus
}

/** moved includes today's edits to previously migrated rows. */
export function createLoftdMigrationDeltaView(
  runtime: Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage'>,
  moved: LoftdMigrationManifest
): LoftdMigrationDeltaView {
  const state = structuredClone(runtime.state)
  subtractLoftdSourceCatalogState(state, moved)
  subtractLoftdMigrationSourceDormantState(state, moved)
  // The server owns the moved projects' tabs now, even ones the older build left unmovable.
  subtractLoftdMigrationScopeWorkspaceSession(state, moved)
  const storage = runtime.terminalScrollbackSnapshotStorage
  return {
    getRepos: () => state.repos,
    getFolderWorkspaces: () => state.folderWorkspaces,
    getProjectGroups: () => state.projectGroups,
    collectLoftdMigrationSourceDormantState: (source, catalog, destinationEnvironmentId) =>
      collectLoftdMigrationSourceDormantState(
        state,
        source,
        catalog,
        storage,
        destinationEnvironmentId
      ).payload,
    inspectLoftdMigrationUntransferredDependencies: (manifest) =>
      collectLoftdMigrationUntransferredDependencyCensus(state, manifest, storage)
  }
}
