import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { getPtyExecutionHost } from '../../../../../shared/terminal/pty/lifecycle/terminal-execution-host'
import { parsePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import type { DashboardAgentRow } from '../rows/dashboard-agent-row'
import type { DashboardSnapshotInput } from './build-dashboard-snapshot'
import type { ActiveDashboardWorkspace } from './dashboard-snapshot-workspaces'
import {
  buildWorktreeBindingIndex,
  canonicalHost,
  matchesHostEvidence,
  resolveWorkspacePairedHubBinding,
  workspaceExecutionHostId,
  type PairedHubHostBinding,
  type ResolvedHostList
} from './paired-hub-host-binding'

function resolveTabHost(
  state: DashboardSnapshotInput,
  worktreeId: string,
  paneKey: string,
  entryTabId: string | undefined,
  rowTabId: string
): { exact: ResolvedHostList; fallback: ExecutionHostId | undefined } {
  const unifiedTabs = state.unifiedTabsByWorktree?.[worktreeId]
  if (!unifiedTabs?.length) {
    return { exact: [], fallback: undefined }
  }
  const targetTabId = entryTabId || rowTabId
  const exactMatches = unifiedTabs.filter(
    (tab) =>
      (tab.contentType === 'agent-session' &&
        tab.id === targetTabId &&
        chatPaneKey(tab.entityId) === paneKey) ||
      (tab.contentType === 'terminal' && (tab.id === targetTabId || tab.entityId === rowTabId))
  )
  if (exactMatches.length > 0) {
    const hosts = new Set<ExecutionHostId>()
    for (const tab of exactMatches) {
      if (tab.executionHostId) {
        hosts.add(canonicalHost(tab.executionHostId))
      }
    }
    return { exact: [...hosts], fallback: undefined }
  }
  // Never let a different-tabId tab override an entry that names its own tabId or has explicit host provenance.
  if (entryTabId) {
    return { exact: [], fallback: undefined }
  }
  const samePaneTabs = unifiedTabs.filter(
    (tab) => tab.contentType === 'agent-session' && chatPaneKey(tab.entityId) === paneKey
  )
  if (samePaneTabs.length !== 1) {
    return { exact: [], fallback: undefined }
  }
  const soleHost = samePaneTabs[0]?.executionHostId
  return {
    exact: [],
    fallback: soleHost ? canonicalHost(soleHost) : undefined
  }
}

function resolvePtyHosts(
  state: DashboardSnapshotInput,
  paneKey: string,
  row: DashboardAgentRow,
  entryTerminalHandle: string | undefined
): ResolvedHostList {
  const parsed = parsePaneKey(paneKey)
  const ptyIds = [
    entryTerminalHandle,
    parsed
      ? state.terminalLayoutsByTabId[parsed.tabId]?.ptyIdsByLeafId?.[parsed.leafId]
      : undefined,
    row.tab.ptyId,
    parsed ? state.ptyIdsByTabId[parsed.tabId]?.[0] : undefined
  ]
  const hosts = new Set<ExecutionHostId>()
  for (const ptyId of ptyIds) {
    if (!ptyId) {
      continue
    }
    const ptyHost = getPtyExecutionHost(ptyId)
    if (ptyHost === 'foreign') {
      return 'conflict'
    }
    if (ptyHost) {
      hosts.add(canonicalHost(ptyHost))
    }
  }
  return [...hosts]
}

/**
 * Prevents rows from a shared worktreeId from being mirrored onto another host's workspace card,
 * refuses ambiguous host-less rows across multiple hosts, and refuses conflicting host evidence
 * unless backed by a unique, verified paired-HUB ownership binding.
 */
export function dashboardRowMatchesWorkspaceHost(
  state: DashboardSnapshotInput,
  workspace: ActiveDashboardWorkspace,
  row: DashboardAgentRow,
  sharedWorktreeId: boolean,
  candidateHosts?: ReadonlySet<ExecutionHostId>,
  pairedHubBinding?: PairedHubHostBinding | null
): boolean {
  const workspaceHostId = workspaceExecutionHostId(workspace)
  const binding =
    pairedHubBinding !== undefined
      ? pairedHubBinding
      : sharedWorktreeId
        ? null
        : resolveWorkspacePairedHubBinding(workspace.worktree, workspace.repo)
  const hosts =
    candidateHosts ??
    new Set<ExecutionHostId>(
      binding ? [binding.sshHostId, binding.runtimeHostId] : [workspaceHostId]
    )
  const paneKey = row.activationPaneKey ?? row.paneKey
  const entry = state.agentStatusByPaneKey.get(paneKey) ?? row.entry
  const { exact: tabHosts, fallback: fallbackTabHost } = resolveTabHost(
    state,
    workspace.worktree.id,
    paneKey,
    entry?.tabId,
    row.tab.id
  )
  const ptyHosts = resolvePtyHosts(state, paneKey, row, entry?.terminalHandle)
  return matchesHostEvidence({
    targetHost: workspaceHostId,
    ptyHosts,
    tabHosts,
    fallbackTabHost,
    connectionId: entry?.connectionId,
    pairedHubBinding: binding,
    candidateHosts: hosts,
    onNoEvidence: () => !sharedWorktreeId
  })
}

export function createHostMatchedDashboardRowsLookup(
  state: DashboardSnapshotInput,
  workspaces: readonly ActiveDashboardWorkspace[]
): (workspace: ActiveDashboardWorkspace) => DashboardAgentRow[] {
  const { counts, hostsByWorktree, uniqueBindingsByWorkspace } =
    buildWorktreeBindingIndex(workspaces)
  return (workspace) => {
    const id = workspace.worktree.id
    const shared = (counts.get(id) ?? 0) > 1
    const hosts = hostsByWorktree.get(id)
    const binding = uniqueBindingsByWorkspace.get(workspace) ?? null
    return state.agentStatusByPaneKey.projection
      .list(id)
      .filter((row) =>
        dashboardRowMatchesWorkspaceHost(state, workspace, row, shared, hosts, binding)
      )
  }
}
