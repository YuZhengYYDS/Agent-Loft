import { decodeSavedLocalTerminalIds } from '../../restoring-sessions/saved-local-terminal-ids'
import { serializeLoftdMigrationValue } from '../../../../shared/loftd-migration/loftd-migration-manifest'
import { isRecord } from '../../../../shared/loftd-migration/loftd-migration-manifest-fields'
import type { PersistedState } from '../../../../shared/loft-profiles/persisted-state-types'
import type { WorkspaceSessionState } from '../../../../shared/workspace-session/workspace-session-state-types'
import { SESSION_FOCUS_FIELDS } from '../../../../shared/workspace-session/workspace-session-host-field-ownership'
import { mergeWorkspaceSessions } from '../../../loft-profiles/project-transfer/profile-project-session-state'
import { collectLayoutLeafIdsInOrder } from '../../../../shared/workspace-layout/terminal-topology/terminal-pane-tree'

const MERGED_SESSION_RECORD_FIELDS = [
  'tabsByWorktree',
  'terminalLayoutsByTabId',
  'openFilesByWorktree',
  'markdownFrontmatterVisible',
  'browserTabsByWorktree',
  'browserPagesByWorkspace',
  'clientHostedBrowserPagesByWorktree',
  'activeBrowserTabIdByWorktree',
  'activeFileIdByWorktree',
  'activeTabTypeByWorktree',
  'activeTabIdByWorktree',
  'unifiedTabs',
  'tabGroups',
  'tabGroupLayouts',
  'activeGroupIdByWorktree',
  'lastVisitedAtByWorktreeId',
  'defaultTerminalTabsAppliedByWorktreeId',
  'terminalPtyIncarnationsByPaneKey',
  'terminalSurfaceTombstonesByPaneKey',
  'sleepingAgentSessionsByPaneKey'
] as const satisfies readonly (keyof WorkspaceSessionState)[]

export type PreparedLoftdMigrationWorkspaceSession = {
  incoming: WorkspaceSessionState | undefined
  merged: WorkspaceSessionState | undefined
}

export function prepareLoftdMigrationWorkspaceSession(
  incoming: WorkspaceSessionState | undefined,
  state: PersistedState
): PreparedLoftdMigrationWorkspaceSession {
  if (!incoming) {
    return { incoming: undefined, merged: undefined }
  }
  incoming = decodeSavedLocalTerminalIds(incoming)
  assertNoSessionRecordConflicts(state.workspaceSession, incoming)
  assertNoSessionEntityConflicts(state.workspaceSession, incoming)
  const merged = mergeWorkspaceSessions(state.workspaceSession, incoming)
  // Focus is one desktop's selection, not saved state: a host already focused keeps all of its own.
  return {
    incoming,
    merged: hasSessionFocus(state.workspaceSession)
      ? { ...merged, ...sessionFocus(state.workspaceSession) }
      : merged
  }
}

/** Every focus field, so none the host left unset is borrowed from the desktop. */
function sessionFocus(session: WorkspaceSessionState): Partial<WorkspaceSessionState> {
  return Object.fromEntries(SESSION_FOCUS_FIELDS.map((field) => [field, session[field] ?? null]))
}

function hasSessionFocus(session: WorkspaceSessionState): boolean {
  return SESSION_FOCUS_FIELDS.some(
    (field) => session[field] !== undefined && session[field] !== null
  )
}

export function applyPreparedLoftdMigrationWorkspaceSession(
  prepared: PreparedLoftdMigrationWorkspaceSession,
  state: PersistedState
): void {
  if (prepared.merged) {
    state.workspaceSession = prepared.merged
  }
}

function assertNoSessionRecordConflicts(
  existing: WorkspaceSessionState,
  incoming: WorkspaceSessionState
): void {
  for (const field of MERGED_SESSION_RECORD_FIELDS) {
    const existingValue: unknown = existing[field]
    const incomingValue: unknown = incoming[field]
    const existingRecord = isRecord(existingValue) ? existingValue : {}
    const incomingRecord = isRecord(incomingValue) ? incomingValue : {}
    for (const [key, value] of Object.entries(incomingRecord)) {
      const current = existingRecord[key]
      if (
        current !== undefined &&
        serializeLoftdMigrationValue(current) !== serializeLoftdMigrationValue(value)
      ) {
        throw new Error(
          `orcad_migration_dormant_id_conflict:workspace_session:${String(field)}:${key}`
        )
      }
    }
  }
}

function assertNoSessionEntityConflicts(
  existing: WorkspaceSessionState,
  incoming: WorkspaceSessionState
): void {
  const existingOwners = collectLoftdMigrationSessionEntityOwners(existing)
  for (const [key, owner] of collectLoftdMigrationSessionEntityOwners(incoming)) {
    if (owner === '\0') {
      throw new Error(`orcad_migration_dormant_id_conflict:workspace_session:${key}`)
    }
    const currentOwner = existingOwners.get(key)
    if (currentOwner !== undefined && currentOwner !== owner) {
      throw new Error(`orcad_migration_dormant_id_conflict:workspace_session:${key}`)
    }
  }
}

export function collectLoftdMigrationSessionEntityOwners(
  session: WorkspaceSessionState
): Map<string, string> {
  const owners = new Map<string, string>()
  visitLoftdMigrationSessionEntities(session, (key, owner) => {
    const current = owners.get(key)
    // Mark every duplicate, even same-owner repeats within the incoming payload.
    owners.set(key, current === undefined ? owner : '\0')
  })
  return owners
}

/** Unique kind:id identities and their owning worktree or tab. */
export function visitLoftdMigrationSessionEntities(
  session: WorkspaceSessionState,
  add: (key: string, owner: string) => void
): void {
  for (const [owner, tabs] of Object.entries(session.tabsByWorktree ?? {})) {
    tabs.forEach((tab) => add(`terminal:${tab.id}`, owner))
  }
  for (const [tabId, layout] of Object.entries(session.terminalLayoutsByTabId ?? {})) {
    const topologyLeaves = collectLayoutLeafIdsInOrder(layout.root)
    topologyLeaves.forEach((leafId) => add(`terminal-leaf:${leafId}`, tabId))
    const topologyIds = new Set(topologyLeaves)
    const recordIds = new Set(
      [
        layout.ptyIdsByLeafId,
        layout.buffersByLeafId,
        layout.scrollbackRefsByLeafId,
        layout.titlesByLeafId
      ].flatMap((record) => Object.keys(record ?? {}))
    )
    // Stale per-pane records still own data; importing their identity must not overwrite it.
    for (const leafId of recordIds) {
      if (!topologyIds.has(leafId)) {
        add(`terminal-leaf:${leafId}`, tabId)
      }
    }
  }
  for (const [owner, workspaces] of Object.entries(session.browserTabsByWorktree ?? {})) {
    workspaces.forEach((workspace) => add(`browser:${workspace.id}`, owner))
  }
  for (const [owner, pages] of Object.entries(session.clientHostedBrowserPagesByWorktree ?? {})) {
    pages.forEach((page) => add(`client-browser-page:${page.browserPageId}`, owner))
  }
  for (const [owner, tabs] of Object.entries(session.unifiedTabs ?? {})) {
    tabs.forEach((tab) => add(`tab:${tab.id}`, owner))
  }
  for (const [owner, groups] of Object.entries(session.tabGroups ?? {})) {
    groups.forEach((group) => add(`group:${group.id}`, owner))
  }
}
