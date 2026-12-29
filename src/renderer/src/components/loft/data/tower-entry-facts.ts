import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import {
  canonicalExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { getPtyExecutionHost } from '../../../../../shared/terminal/pty/lifecycle/terminal-execution-host'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  matchesHostEvidence,
  type PairedHubHostBinding
} from '@/components/dashboard/snapshot/paired-hub-host-binding'

/** The few AgentStatusEntry fields the tower reads, as primitives so a selector can compare them cheaply. */
export type TowerEntryFact = {
  model: string | null
  /** orchestration.attention.categories holds 'input' or 'approval'. */
  pendingInputOrApproval: boolean
  dispatchId: string | null
  dispatchStatus: string | null
  taskTitle: string | null
}

export type TowerEntryHostMatchOptions = {
  /** Allow implicit local matching when `entry` has no explicit host provenance. */
  allowImplicitLocal?: boolean
  /** Explicitly verified host from a snapshot card or tab (used when a native structured session omits `connectionId`). */
  verifiedHostId?: string | null
  /** Explicit host(s) resolved from the entry's matching unified tab by `tabId`. */
  tabHostId?: string | null
  tabHostIds?: readonly ExecutionHostId[]
  /** Sole same-pane tab host, consulted only when entry lacks explicit PTY/connection/tabId provenance. */
  fallbackTabHostId?: string | null
  /** All distinct target hosts requesting this paneKey, used to refuse ambiguous bare connectionIds. */
  candidateHostIds?: readonly string[]
  /** Unique, verified paired-HUB ownership binding for this worktree, when one exists. */
  pairedHubBinding?: PairedHubHostBinding | null
}

/** Host-qualified lookup key so two hosts sharing a paneKey never mirror facts across hosts. */
export function towerEntryFactKey(hostId: string, paneKey: string): string {
  return JSON.stringify([hostId, paneKey])
}

/** Resolve an entry's explicit tab host strictly by tabId so a bare or other-tabId tab never overrides provenance. */
export function resolveTowerEntryTabHost(
  unifiedTabsByWorktree: Readonly<Record<string, readonly Tab[]>> | undefined,
  paneKey: string,
  entry: Pick<AgentStatusEntry, 'tabId' | 'worktreeId'> | undefined,
  fallback?: { tabId?: string; worktreeId?: string }
): { exact: readonly ExecutionHostId[]; fallback: ExecutionHostId | undefined } {
  const worktreeId = entry?.worktreeId ?? fallback?.worktreeId
  const unifiedTabs = worktreeId ? unifiedTabsByWorktree?.[worktreeId] : undefined
  if (!unifiedTabs?.length) {
    return { exact: [], fallback: undefined }
  }
  const targetTabId = entry?.tabId ?? fallback?.tabId
  if (targetTabId) {
    const exactMatches = unifiedTabs.filter(
      (tab) =>
        (tab.contentType === 'agent-session' &&
          tab.id === targetTabId &&
          chatPaneKey(tab.entityId) === paneKey) ||
        (tab.contentType === 'terminal' && (tab.id === targetTabId || tab.entityId === targetTabId))
    )
    if (exactMatches.length > 0) {
      const hosts = new Set<ExecutionHostId>()
      for (const tab of exactMatches) {
        if (tab.executionHostId) {
          hosts.add(canonicalExecutionHostId(tab.executionHostId) ?? tab.executionHostId)
        }
      }
      return { exact: [...hosts], fallback: undefined }
    }
    if (entry?.tabId) {
      return { exact: [], fallback: undefined }
    }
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
    fallback: soleHost ? (canonicalExecutionHostId(soleHost) ?? soleHost) : undefined
  }
}

export function towerEntryMatchesHost(
  entry: Pick<AgentStatusEntry, 'connectionId' | 'terminalHandle'> | undefined,
  hostId: string,
  options?: TowerEntryHostMatchOptions
): boolean {
  if (!entry || !hostId) {
    return false
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers pass ExecutionHostId or wire host strings preserved when unparseable.
  const targetHost = (canonicalExecutionHostId(hostId) ?? hostId) as ExecutionHostId
  const rawPtyHost = getPtyExecutionHost(entry.terminalHandle)
  const ptyHosts: readonly ExecutionHostId[] | 'conflict' =
    rawPtyHost === 'foreign'
      ? 'conflict'
      : rawPtyHost
        ? [canonicalExecutionHostId(rawPtyHost) ?? rawPtyHost]
        : []
  const tabHosts: readonly ExecutionHostId[] = options?.tabHostIds
    ? options.tabHostIds.map((host) => canonicalExecutionHostId(host) ?? host)
    : options?.tabHostId
      ? [
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers pass ExecutionHostId or wire host strings preserved when unparseable.
          (canonicalExecutionHostId(options.tabHostId) ?? options.tabHostId) as ExecutionHostId
        ]
      : []
  const fallbackTabHost = options?.fallbackTabHostId
    ? // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers pass ExecutionHostId or wire host strings preserved when unparseable.
      ((canonicalExecutionHostId(options.fallbackTabHostId) ??
        options.fallbackTabHostId) as ExecutionHostId)
    : undefined
  const candidateHosts = options?.candidateHostIds
    ? new Set<ExecutionHostId>(
        options.candidateHostIds.map(
          (candidate) =>
            // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers pass ExecutionHostId or wire host strings preserved when unparseable.
            (canonicalExecutionHostId(candidate) ?? candidate) as ExecutionHostId
        )
      )
    : undefined

  return matchesHostEvidence({
    targetHost,
    ptyHosts,
    tabHosts,
    fallbackTabHost,
    connectionId: entry.connectionId,
    pairedHubBinding: options?.pairedHubBinding,
    candidateHosts,
    onNoEvidence: () => {
      if (options?.verifiedHostId) {
        const verified = canonicalExecutionHostId(options.verifiedHostId) ?? options.verifiedHostId
        return verified === targetHost
      }
      return options?.allowImplicitLocal !== false && targetHost === LOCAL_EXECUTION_HOST_ID
    }
  })
}

export function towerEntryFact(entry: AgentStatusEntry | undefined): TowerEntryFact | null {
  if (!entry) {
    return null
  }
  const categories = entry.orchestration?.attention?.categories ?? []
  return {
    model: entry.model?.trim() || null,
    pendingInputOrApproval: categories.includes('input') || categories.includes('approval'),
    dispatchId: entry.orchestration?.dispatchId ?? null,
    dispatchStatus: entry.orchestration?.dispatchStatus ?? null,
    taskTitle: entry.orchestration?.taskTitle?.trim() || null
  }
}

export function packTowerEntryFact(fact: TowerEntryFact | null): string {
  return fact ? JSON.stringify(fact) : ''
}

export function unpackTowerEntryFact(packed: string): TowerEntryFact | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: packTowerEntryFact is the only writer of this string.
  return packed ? (JSON.parse(packed) as TowerEntryFact) : null
}
