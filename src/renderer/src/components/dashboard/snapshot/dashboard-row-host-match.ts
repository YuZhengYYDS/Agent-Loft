import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import {
  canonicalExecutionHostId,
  getWorktreeExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { getPtyExecutionHost } from '../../../../../shared/terminal/pty/lifecycle/terminal-execution-host'
import { parsePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import type { DashboardAgentRow } from '../rows/dashboard-agent-row'
import type { DashboardSnapshotInput } from './build-dashboard-snapshot'
import type { ActiveDashboardWorkspace } from './dashboard-snapshot-workspaces'

type ResolvedRowHost = ExecutionHostId | 'conflict' | undefined

type ConnectionHostEvidence =
  | { kind: 'none' }
  | { kind: 'exact'; hostId: ExecutionHostId }
  | { kind: 'bare'; ssh: ExecutionHostId; runtime: ExecutionHostId }

function workspaceExecutionHostId(workspace: ActiveDashboardWorkspace): ExecutionHostId {
  const explicit = getWorktreeExecutionHostId(workspace.worktree, workspace.repo ?? undefined)
  if (explicit !== LOCAL_EXECUTION_HOST_ID) {
    return canonicalExecutionHostId(explicit) ?? explicit
  }
  const runtimeOwner = workspace.worktree.runtimeOwnerEnvironmentId?.trim()
  if (
    !workspace.worktree.hostId &&
    !workspace.repo?.executionHostId &&
    !workspace.repo?.connectionId &&
    runtimeOwner
  ) {
    return toRuntimeExecutionHostId(runtimeOwner)
  }
  return explicit
}

function resolveTabHost(
  state: DashboardSnapshotInput,
  worktreeId: string,
  paneKey: string,
  entryTabId: string | undefined,
  rowTabId: string
): { exact: ResolvedRowHost; fallback: ExecutionHostId | undefined } {
  const unifiedTabs = state.unifiedTabsByWorktree?.[worktreeId]
  if (!unifiedTabs?.length) {
    return { exact: undefined, fallback: undefined }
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
        hosts.add(canonicalExecutionHostId(tab.executionHostId) ?? tab.executionHostId)
      }
    }
    if (hosts.size > 1) {
      return { exact: 'conflict', fallback: undefined }
    }
    return { exact: hosts.size === 1 ? [...hosts][0] : undefined, fallback: undefined }
  }
  // Never let a different-tabId tab override an entry that names its own tabId or has explicit host provenance.
  if (entryTabId) {
    return { exact: undefined, fallback: undefined }
  }
  const samePaneTabs = unifiedTabs.filter(
    (tab) => tab.contentType === 'agent-session' && chatPaneKey(tab.entityId) === paneKey
  )
  if (samePaneTabs.length !== 1) {
    return { exact: undefined, fallback: undefined }
  }
  const soleHost = samePaneTabs[0]?.executionHostId
  return {
    exact: undefined,
    fallback: soleHost ? (canonicalExecutionHostId(soleHost) ?? soleHost) : undefined
  }
}

function resolvePtyHost(
  state: DashboardSnapshotInput,
  paneKey: string,
  row: DashboardAgentRow,
  entryTerminalHandle: string | undefined
): ResolvedRowHost {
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
      hosts.add(canonicalExecutionHostId(ptyHost) ?? ptyHost)
    }
  }
  if (hosts.size > 1) {
    return 'conflict'
  }
  return hosts.size === 1 ? [...hosts][0] : undefined
}

function parseConnectionEvidence(connectionId: string | null | undefined): ConnectionHostEvidence {
  if (connectionId === undefined) {
    return { kind: 'none' }
  }
  if (connectionId === null) {
    return { kind: 'exact', hostId: LOCAL_EXECUTION_HOST_ID }
  }
  const trimmed = connectionId.trim()
  if (!trimmed) {
    return { kind: 'none' }
  }
  const normalized = canonicalExecutionHostId(trimmed)
  if (normalized) {
    return { kind: 'exact', hostId: normalized }
  }
  return {
    kind: 'bare',
    ssh: toSshExecutionHostId(trimmed),
    runtime: toRuntimeExecutionHostId(trimmed)
  }
}

function resolveRowHostId(
  state: DashboardSnapshotInput,
  worktreeId: string,
  row: DashboardAgentRow,
  candidateHosts: ReadonlySet<ExecutionHostId>
): ResolvedRowHost {
  const paneKey = row.activationPaneKey ?? row.paneKey
  const entry = state.agentStatusByPaneKey.get(paneKey) ?? row.entry
  const { exact: tabHost, fallback: fallbackTabHost } = resolveTabHost(
    state,
    worktreeId,
    paneKey,
    entry?.tabId,
    row.tab.id
  )
  const ptyHost = resolvePtyHost(state, paneKey, row, entry?.terminalHandle)
  if (tabHost === 'conflict' || ptyHost === 'conflict') {
    return 'conflict'
  }
  if (tabHost && ptyHost && tabHost !== ptyHost) {
    return 'conflict'
  }
  const provenHost = ptyHost ?? tabHost
  const conn = parseConnectionEvidence(entry?.connectionId)
  if (conn.kind === 'exact') {
    if (provenHost && provenHost !== conn.hostId) {
      return 'conflict'
    }
    return conn.hostId
  }
  if (conn.kind === 'bare') {
    if (provenHost) {
      return provenHost === conn.ssh || provenHost === conn.runtime ? provenHost : 'conflict'
    }
    const hasSsh = candidateHosts.has(conn.ssh)
    const hasRuntime = candidateHosts.has(conn.runtime)
    if (hasSsh && hasRuntime) {
      return 'conflict'
    }
    if (hasRuntime) {
      return conn.runtime
    }
    return conn.ssh
  }
  return provenHost ?? fallbackTabHost
}

/**
 * Prevents rows from a shared worktreeId from being mirrored onto another host's workspace card,
 * refuses ambiguous host-less rows across multiple hosts, and refuses conflicting host evidence.
 */
export function dashboardRowMatchesWorkspaceHost(
  state: DashboardSnapshotInput,
  workspace: ActiveDashboardWorkspace,
  row: DashboardAgentRow,
  sharedWorktreeId: boolean,
  candidateHosts?: ReadonlySet<ExecutionHostId>
): boolean {
  const workspaceHostId = workspaceExecutionHostId(workspace)
  const hosts = candidateHosts ?? new Set<ExecutionHostId>([workspaceHostId])
  const rowHost = resolveRowHostId(state, workspace.worktree.id, row, hosts)
  if (rowHost === 'conflict') {
    return false
  }
  if (rowHost === undefined) {
    return !sharedWorktreeId
  }
  return rowHost === workspaceHostId
}

export function createHostMatchedDashboardRowsLookup(
  state: DashboardSnapshotInput,
  workspaces: readonly ActiveDashboardWorkspace[]
): (workspace: ActiveDashboardWorkspace) => DashboardAgentRow[] {
  const counts = new Map<string, number>()
  const hostsByWorktree = new Map<string, Set<ExecutionHostId>>()
  for (const workspace of workspaces) {
    const id = workspace.worktree.id
    counts.set(id, (counts.get(id) ?? 0) + 1)
    const set = hostsByWorktree.get(id) ?? new Set<ExecutionHostId>()
    set.add(workspaceExecutionHostId(workspace))
    hostsByWorktree.set(id, set)
  }
  return (workspace) => {
    const id = workspace.worktree.id
    const shared = (counts.get(id) ?? 0) > 1
    const hosts = hostsByWorktree.get(id)
    return state.agentStatusByPaneKey.projection
      .list(id)
      .filter((row) => dashboardRowMatchesWorkspaceHost(state, workspace, row, shared, hosts))
  }
}
