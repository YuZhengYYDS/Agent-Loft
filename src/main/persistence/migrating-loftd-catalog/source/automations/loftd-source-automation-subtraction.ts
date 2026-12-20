import { getAutomationRunRepoId } from '../../../../../shared/automations/history/automation-run-identity'
import type { LoftdMigrationManifest } from '../../../../../shared/loftd-migration/loftd-migration-manifest'
import type { PersistedState } from '../../../../../shared/loft-profiles/persisted-state-types'
import {
  createLoftdMigrationSourceScope,
  loftdMigrationOwnsRepoId
} from '../catalog/loftd-source-scope'

/** Include rows a downgraded build added to moved projects. */
export function subtractLoftdMigrationSourceAutomationState(
  state: PersistedState,
  manifest: LoftdMigrationManifest
): void {
  const scope = createLoftdMigrationSourceScope({
    source: manifest.source,
    catalog: manifest.payload,
    repos: state.repos
  })
  const automationIds = new Set([
    ...(manifest.payload.dormantState?.automations ?? []).map((entry) => entry.id),
    ...state.automations
      .filter(
        (entry) =>
          loftdMigrationOwnsRepoId(scope, getAutomationRunRepoId(entry)) &&
          (entry.executionTargetType !== 'ssh' || entry.executionTargetId === scope.targetId)
      )
      .map((entry) => entry.id)
  ])
  const runIds = new Set((manifest.payload.dormantState?.automationRuns ?? []).map((run) => run.id))
  state.automations = state.automations.filter((entry) => !automationIds.has(entry.id))
  state.automationRuns = state.automationRuns.filter(
    (run) => !runIds.has(run.id) && !automationIds.has(run.automationId)
  )
}
