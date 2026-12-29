import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import {
  canonicalExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { getPtyExecutionHost } from '../../../../../shared/terminal/pty/lifecycle/terminal-execution-host'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'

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
  /** Explicit host resolved from the entry's matching unified tab by `tabId`. */
  tabHostId?: string | null
  /** Sole same-pane tab host, consulted only when entry lacks explicit PTY/connection/tabId provenance. */
  fallbackTabHostId?: string | null
  /** All distinct target hosts requesting this paneKey, used to refuse ambiguous bare connectionIds. */
  candidateHostIds?: readonly string[]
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
): { exact: ExecutionHostId | 'conflict' | undefined; fallback: ExecutionHostId | undefined } {
  const worktreeId = entry?.worktreeId ?? fallback?.worktreeId
  const unifiedTabs = worktreeId ? unifiedTabsByWorktree?.[worktreeId] : undefined
  if (!unifiedTabs?.length) {
    return { exact: undefined, fallback: undefined }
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
      if (hosts.size > 1) {
        return { exact: 'conflict', fallback: undefined }
      }
      return { exact: hosts.size === 1 ? [...hosts][0] : undefined, fallback: undefined }
    }
    if (entry?.tabId) {
      return { exact: undefined, fallback: undefined }
    }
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

export function towerEntryMatchesHost(
  entry: Pick<AgentStatusEntry, 'connectionId' | 'terminalHandle'> | undefined,
  hostId: string,
  options?: TowerEntryHostMatchOptions
): boolean {
  if (!entry || !hostId) {
    return false
  }
  const targetHost = canonicalExecutionHostId(hostId) ?? hostId
  const rawPtyHost = getPtyExecutionHost(entry.terminalHandle)
  if (rawPtyHost === 'foreign') {
    return false
  }
  const ptyHost = rawPtyHost ? (canonicalExecutionHostId(rawPtyHost) ?? rawPtyHost) : undefined
  const tabHost = options?.tabHostId
    ? (canonicalExecutionHostId(options.tabHostId) ?? options.tabHostId)
    : undefined
  const fallbackTabHost = options?.fallbackTabHostId
    ? (canonicalExecutionHostId(options.fallbackTabHostId) ?? options.fallbackTabHostId)
    : undefined
  if (ptyHost && tabHost && ptyHost !== tabHost) {
    return false
  }
  const provenHost = ptyHost ?? tabHost

  if (entry.connectionId === null) {
    if (provenHost && provenHost !== LOCAL_EXECUTION_HOST_ID) {
      return false
    }
    return targetHost === LOCAL_EXECUTION_HOST_ID
  }
  if (entry.connectionId === undefined || !entry.connectionId.trim()) {
    const resolvedHost = provenHost ?? fallbackTabHost
    if (resolvedHost) {
      return resolvedHost === targetHost
    }
    if (options?.verifiedHostId) {
      const verified = canonicalExecutionHostId(options.verifiedHostId) ?? options.verifiedHostId
      return verified === targetHost
    }
    return options?.allowImplicitLocal !== false && targetHost === LOCAL_EXECUTION_HOST_ID
  }

  const trimmed = entry.connectionId.trim()
  const exactConnHost = canonicalExecutionHostId(trimmed)
  if (exactConnHost) {
    if (provenHost && provenHost !== exactConnHost) {
      return false
    }
    return exactConnHost === targetHost
  }

  const sshHost = toSshExecutionHostId(trimmed)
  const runtimeHost = toRuntimeExecutionHostId(trimmed)
  if (provenHost) {
    if (provenHost !== sshHost && provenHost !== runtimeHost) {
      return false
    }
    return provenHost === targetHost
  }
  if (options?.candidateHostIds) {
    const candidates = new Set(
      options.candidateHostIds.map((candidate) => canonicalExecutionHostId(candidate) ?? candidate)
    )
    if (candidates.has(sshHost) && candidates.has(runtimeHost)) {
      return false
    }
  }
  return targetHost === runtimeHost || targetHost === sshHost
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
