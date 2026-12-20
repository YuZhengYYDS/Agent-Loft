// Export only additions from older builds by subtracting prior migrations from a profile copy.
import type {
  OrcadMigrationCatalogPayload,
  OrcadMigrationDormantStatePayload,
  OrcadMigrationManifest,
  OrcadMigrationManifestSource
} from '../../../../../shared/loftd-migration/loftd-migration-manifest'
import type { FolderWorkspace } from '../../../../../shared/folder-workspaces/folder-workspace-types'
import type { ProjectGroup } from '../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import { subtractOrcadSourceCatalogState } from './loftd-source-catalog-subtraction'
import {
  collectOrcadMigrationUntransferredDependencyCensus,
  type OrcadMigrationSourceDependencyCensus
} from '../sessions/loftd-source-dependency-census'
import { subtractOrcadMigrationSourceDormantState } from '../dormancy/loftd-source-dormant-subtraction'
import { collectOrcadMigrationSourceDormantState } from '../dormancy/loftd-source-dormant-state'
import { subtractOrcadMigrationScopeWorkspaceSession } from '../sessions/loftd-source-workspace-session-subtraction'

export type OrcadMigrationDeltaView = {
  getRepos: () => Repo[]
  getFolderWorkspaces: () => FolderWorkspace[]
  getProjectGroups: () => ProjectGroup[]
  collectOrcadMigrationSourceDormantState: (
    source: OrcadMigrationManifestSource,
    catalog: OrcadMigrationCatalogPayload,
    destinationEnvironmentId?: string
  ) => OrcadMigrationDormantStatePayload
  inspectOrcadMigrationUntransferredDependencies: (
    manifest: OrcadMigrationManifest
  ) => OrcadMigrationSourceDependencyCensus
}

/** moved includes today's edits to previously migrated rows. */
export function createOrcadMigrationDeltaView(
  runtime: Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage'>,
  moved: OrcadMigrationManifest
): OrcadMigrationDeltaView {
  const state = structuredClone(runtime.state)
  subtractOrcadSourceCatalogState(state, moved)
  subtractOrcadMigrationSourceDormantState(state, moved)
  // The server owns the moved projects' tabs now, even ones the older build left unmovable.
  subtractOrcadMigrationScopeWorkspaceSession(state, moved)
  const storage = runtime.terminalScrollbackSnapshotStorage
  return {
    getRepos: () => state.repos,
    getFolderWorkspaces: () => state.folderWorkspaces,
    getProjectGroups: () => state.projectGroups,
    collectOrcadMigrationSourceDormantState: (source, catalog, destinationEnvironmentId) =>
      collectOrcadMigrationSourceDormantState(
        state,
        source,
        catalog,
        storage,
        destinationEnvironmentId
      ).payload,
    inspectOrcadMigrationUntransferredDependencies: (manifest) =>
      collectOrcadMigrationUntransferredDependencyCensus(state, manifest, storage)
  }
}
