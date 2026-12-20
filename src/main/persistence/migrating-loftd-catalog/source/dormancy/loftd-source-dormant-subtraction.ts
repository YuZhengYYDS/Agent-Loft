import type { LoftdMigrationManifest } from '../../../../../shared/loftd-migration/loftd-migration-manifest'
import type { PersistedState } from '../../../../../shared/loft-profiles/persisted-state-types'
import { subtractLoftdSourceWorktreeMetadata } from '../worktrees/loftd-source-worktree-metadata'
import { subtractLoftdMigrationSourceAutomationState } from '../automations/loftd-source-automation-subtraction'
import { subtractLoftdMigrationSourceWorkspaceSession } from '../sessions/loftd-source-workspace-session-subtraction'
import { subtractLoftdMigrationClientState } from '../clients/loftd-source-client-subtraction'

/** Mutate a delta-view copy only. */
export function subtractLoftdMigrationSourceDormantState(
  state: PersistedState,
  manifest: LoftdMigrationManifest
): void {
  // Include state a downgraded build added even when the manifest had none.
  subtractLoftdSourceWorktreeMetadata(state, manifest)
  subtractLoftdMigrationSourceAutomationState(state, manifest)
  const dormant = manifest.payload.dormantState
  if (!dormant) {
    return
  }
  dormant.worktreeLineage.forEach((entry) => delete state.worktreeLineageById[entry.sourceKey])
  dormant.workspaceLineage.forEach(
    (entry) => delete state.workspaceLineageByChildKey[entry.sourceKey]
  )
  for (const preset of dormant.sparsePresets) {
    const remaining = (state.sparsePresetsByRepo[preset.repoId] ?? []).filter(
      (entry) => entry.id !== preset.id
    )
    if (remaining.length > 0) {
      state.sparsePresetsByRepo[preset.repoId] = remaining
    } else {
      delete state.sparsePresetsByRepo[preset.repoId]
    }
  }
  for (const entry of dormant.retiredWorktreeNames) {
    delete state.retiredWorktreeNamesByRepo?.[entry.repoId]
  }
  subtractLoftdMigrationSourceWorkspaceSession(state, manifest)
  subtractLoftdMigrationClientState(state, manifest)
  // Retain snapshot files: the prior durable profile and rollback evidence can still reference them.
}
