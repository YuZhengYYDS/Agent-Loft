// Offer "Move anyway" only when a consent-free preview shows it clears the blockers.
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import { collectLoftdMigrationUntransferredDependencyCensus } from '../sessions/loftd-source-dependency-census'
import { collectLoftdMigrationSourceDormantState } from '../dormancy/loftd-source-dormant-state'
import type { LoftdMigrationDeltaView } from './loftd-source-delta-view'

export function createLoftdMigrationLeaveBehindView(
  runtime: Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage'>,
  targetId: string
): LoftdMigrationDeltaView {
  // Read-only collectors make a shallow copy sufficient.
  const state = {
    ...runtime.state,
    sshTargets: runtime.state.sshTargets.map((target) =>
      target.id === targetId
        ? { ...target, managedServerLeaveBehind: { confirmedAt: new Date(0).toISOString() } }
        : target
    )
  }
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
