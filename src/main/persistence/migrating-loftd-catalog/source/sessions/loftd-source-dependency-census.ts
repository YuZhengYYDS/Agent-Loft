import type { LoftdMigrationManifest } from '../../../../../shared/loftd-migration/loftd-migration-manifest'
import {
  LOFTD_MIGRATION_DEPENDENCY_KINDS,
  type LoftdMigrationDependencyKind
} from '../../../../../shared/loftd-migration/loftd-migration-preflight'
import type { PersistedState } from '../../../../../shared/loft-profiles/persisted-state-types'
import type { TerminalScrollbackSnapshotStorage } from '../../../../pty/scrollback/terminal-scrollback-snapshots'
import {
  inspectLoftdMigrationSourceSessions,
  type LoftdMigrationSourceSessionInspection
} from './loftd-source-session-dependencies'
import {
  collectLoftdMigrationSourceDormantState,
  loftdMigrationLeavesBehind
} from '../dormancy/loftd-source-dormant-state'
import {
  createLoftdMigrationSourceScope,
  loftdMigrationOwnerMatchesScope,
  loftdMigrationPartitionScope,
  type LoftdMigrationSourceScope
} from '../catalog/loftd-source-scope'
import { paneBelongsToTabs } from '../../../../../shared/workspace-session/workspace-session-pane-ownership'

export type LoftdMigrationSourceDependencyCensus = {
  totalCount: number
  counts: Record<LoftdMigrationDependencyKind, number>
  /** Blocker names and remedies where available. */
  names?: Partial<Record<LoftdMigrationDependencyKind, string[]>>
}

export function collectLoftdMigrationUntransferredDependencyCensus(
  state: PersistedState,
  manifest: LoftdMigrationManifest,
  storage?: TerminalScrollbackSnapshotStorage
): LoftdMigrationSourceDependencyCensus {
  const scope = createLoftdMigrationSourceScope({
    source: manifest.source,
    catalog: manifest.payload,
    repos: state.repos
  })
  const sessions = inspectLoftdMigrationSourceSessions(state, {
    hostId: scope.hostId,
    ownerMatches: (ownerKey, partitionHostId) =>
      loftdMigrationOwnerMatchesScope(
        ownerKey,
        loftdMigrationPartitionScope(scope, partitionHostId)
      )
  })
  const dormant = collectLoftdMigrationSourceDormantState(
    state,
    manifest.source,
    manifest.payload,
    storage,
    manifest.destinationEnvironmentId
  )
  const counts: Record<LoftdMigrationDependencyKind, number> = {
    ...dormant.blockedCounts,
    'terminal-lease': state.sshRemotePtyLeases.filter(
      (lease) => lease.targetId === scope.targetId && lease.state !== 'terminated'
    ).length,
    // Retained recoveries can stay behind; the terminal gate still requires exit.
    'terminal-recovery': loftdMigrationLeavesBehind(state, scope.targetId)
      ? 0
      : countTerminalRecoveryState(state, scope, sessions)
  }
  return {
    counts,
    totalCount: LOFTD_MIGRATION_DEPENDENCY_KINDS.reduce((total, kind) => total + counts[kind], 0),
    names: {
      ...(dormant.blockedSessionItems.length > 0
        ? { 'workspace-session': dormant.blockedSessionItems }
        : {}),
      ...(dormant.runningAutomationItems.length > 0
        ? { 'automation-run': dormant.runningAutomationItems }
        : {})
    }
  }
}

// The terminal gate proves recovery leases exited; hook aliases add no independent terminal ownership.
function countTerminalRecoveryState(
  state: PersistedState,
  scope: LoftdMigrationSourceScope,
  sessions: LoftdMigrationSourceSessionInspection
): number {
  return state.migrationUnsupportedPtyEntries.filter(
    (entry) =>
      loftdMigrationOwnerMatchesScope(entry.worktreeId, scope) ||
      (entry.tabId ? sessions.tabIds.has(entry.tabId) : false) ||
      sessions.ptyIds.has(entry.ptyId) ||
      (entry.paneKey ? paneBelongsToTabs(entry.paneKey, sessions.tabIds) : false)
  ).length
}
