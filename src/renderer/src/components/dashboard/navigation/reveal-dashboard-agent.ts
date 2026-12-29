import { revealTerminalPane } from '@/lib/workspace/activation/reveal-terminal-pane'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { activateStructuredAgentSessionTab } from '@/lib/agent-session/structured-agent-session-tab-activation'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForTab
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { useAppStore } from '@/store/index'
import { canonicalExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { DashboardRevealAgentArgs } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'

export function revealDashboardAgent(args: DashboardRevealAgentArgs): boolean {
  const state = useAppStore.getState()
  const expectedHost = args.executionHostId
    ? (canonicalExecutionHostId(args.executionHostId) ?? args.executionHostId)
    : null
  const tabs = state.unifiedTabsByWorktree[args.worktreeId] ?? []
  const matchesHost = (candidate: (typeof tabs)[number]): boolean => {
    if (!expectedHost) {
      return true
    }
    const owner = structuredAgentSessionOwnerForTab(state, candidate)
    if (!owner) {
      return false
    }
    return (canonicalExecutionHostId(owner) ?? owner) === expectedHost
  }
  const tab =
    tabs.find(
      (candidate) =>
        candidate.worktreeId === args.worktreeId &&
        candidate.contentType === 'agent-session' &&
        candidate.id === args.tabId &&
        (!args.sessionId || candidate.entityId === args.sessionId) &&
        matchesHost(candidate)
    ) ??
    (args.sessionId
      ? tabs.find(
          (candidate) =>
            candidate.worktreeId === args.worktreeId &&
            candidate.contentType === 'agent-session' &&
            candidate.entityId === args.sessionId &&
            matchesHost(candidate)
        )
      : undefined)
  if (tab) {
    const owner = structuredAgentSessionOwnerForTab(state, tab)
    const target = structuredAgentSessionTargetForTab(state, tab)
    if (!target) {
      return false
    }
    if (
      activateAndRevealWorkspace(
        args.worktreeId,
        owner ? { executionHostId: owner } : undefined
      ) === false
    ) {
      return false
    }
    return activateStructuredAgentSessionTab({
      worktreeId: args.worktreeId,
      tabId: tab.id,
      target,
      flashPane: true
    })
  }
  // A structured chat session without an open matching tab must not fall through to terminal pane reveal.
  if (args.sessionId) {
    return false
  }
  return revealTerminalPane({
    worktreeId: args.worktreeId,
    tabId: args.tabId,
    leafId: args.leafId,
    executionHostId: args.executionHostId ?? null
  })
}
