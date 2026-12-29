import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import {
  getConnectionExecutionHostId,
  getWorktreeExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { getPtyExecutionHost } from '../../../../../shared/terminal/pty/lifecycle/terminal-execution-host'
import { parsePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import { isExecutionHostAliasForWorktree } from '@/lib/workspace/ownership/worktree-execution-host-alias'
import type { DashboardAgentRow } from '../rows/dashboard-agent-row'
import type { DashboardSnapshotInput } from './build-dashboard-snapshot'
import type { ActiveDashboardWorkspace } from './dashboard-snapshot-workspaces'

function resolveRowHostId(
  state: DashboardSnapshotInput,
  workspace: ActiveDashboardWorkspace,
  row: DashboardAgentRow
): ExecutionHostId | 'foreign' | undefined {
  const worktreeId = workspace.worktree.id
  const paneKey = row.activationPaneKey ?? row.paneKey
  const entry = state.agentStatusByPaneKey.get(paneKey) ?? row.entry
  const unifiedTabs = state.unifiedTabsByWorktree?.[worktreeId]
  if (unifiedTabs) {
    for (const tab of unifiedTabs) {
      if (
        (tab.contentType === 'agent-session' && chatPaneKey(tab.entityId) === paneKey) ||
        (tab.contentType === 'terminal' && tab.entityId === row.tab.id)
      ) {
        if (tab.executionHostId) {
          return tab.executionHostId
        }
        break
      }
    }
  }
  const parsed = parsePaneKey(paneKey)
  const ptyId =
    (parsed && state.terminalLayoutsByTabId[parsed.tabId]?.ptyIdsByLeafId?.[parsed.leafId]) ??
    entry?.terminalHandle ??
    row.tab.ptyId ??
    (parsed ? state.ptyIdsByTabId[parsed.tabId]?.[0] : undefined)
  const ptyHost = getPtyExecutionHost(ptyId)
  if (ptyHost) {
    return ptyHost
  }
  if (entry?.connectionId === undefined) {
    return undefined
  }
  if (entry.connectionId === null) {
    return LOCAL_EXECUTION_HOST_ID
  }
  const normalized = normalizeExecutionHostId(entry.connectionId)
  if (normalized) {
    return normalized
  }
  const runtimeOwner = workspace.worktree.runtimeOwnerEnvironmentId?.trim()
  if (runtimeOwner && entry.connectionId === runtimeOwner) {
    return toRuntimeExecutionHostId(runtimeOwner)
  }
  return getConnectionExecutionHostId(entry.connectionId)
}

/**
 * Prevents rows from a shared worktreeId from being mirrored onto another host's workspace card,
 * and refuses ambiguous host-less rows whenever multiple hosts share that worktreeId.
 */
export function dashboardRowMatchesWorkspaceHost(
  state: DashboardSnapshotInput,
  workspace: ActiveDashboardWorkspace,
  row: DashboardAgentRow,
  sharedWorktreeId: boolean
): boolean {
  const rowHost = resolveRowHostId(state, workspace, row)
  if (rowHost === undefined) {
    return !sharedWorktreeId
  }
  const workspaceHostId = getWorktreeExecutionHostId(
    workspace.worktree,
    workspace.repo ?? undefined
  )
  return (
    rowHost === workspaceHostId ||
    (rowHost !== 'foreign' &&
      isExecutionHostAliasForWorktree(rowHost, {
        ...workspace.worktree,
        hostId:
          workspace.worktree.hostId ??
          (workspace.worktree.runtimeOwnerEnvironmentId?.trim() ? undefined : workspaceHostId)
      }))
  )
}

export function createHostMatchedDashboardRowsLookup(
  state: DashboardSnapshotInput,
  workspaces: readonly ActiveDashboardWorkspace[]
): (workspace: ActiveDashboardWorkspace) => DashboardAgentRow[] {
  const counts = new Map<string, number>()
  for (const workspace of workspaces) {
    counts.set(workspace.worktree.id, (counts.get(workspace.worktree.id) ?? 0) + 1)
  }
  return (workspace) => {
    const shared = (counts.get(workspace.worktree.id) ?? 0) > 1
    return state.agentStatusByPaneKey.projection
      .list(workspace.worktree.id)
      .filter((row) => dashboardRowMatchesWorkspaceHost(state, workspace, row, shared))
  }
}
