import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { makeStructuredChatTab } from '@/store/slices/tabs/tab-group.test-fixture'
import { revealDashboardAgent } from './reveal-dashboard-agent'

const { activateAndRevealWorkspace, activateStructuredAgentSessionTab, revealTerminalPane } =
  vi.hoisted(() => ({
    activateAndRevealWorkspace: vi.fn(() => true),
    activateStructuredAgentSessionTab: vi.fn(() => true),
    revealTerminalPane: vi.fn(() => true)
  }))

vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorkspace
}))
vi.mock('@/lib/agent-session/structured-agent-session-tab-activation', () => ({
  activateStructuredAgentSessionTab
}))
vi.mock('@/lib/workspace/activation/reveal-terminal-pane', () => ({
  revealTerminalPane
}))

const SHARED_WT = 'repo-1::/wt-shared'

beforeEach(() => {
  vi.clearAllMocks()
  useAppStore.setState({ unifiedTabsByWorktree: {} })
})

afterEach(() => {
  useAppStore.setState({ unifiedTabsByWorktree: {} })
})

describe('revealDashboardAgent host + session matching', () => {
  it('never picks a local same-ID tab when revealing a remote card and matches both hostId and sessionId', () => {
    const localTab = {
      ...makeStructuredChatTab({
        id: 'tab-shared',
        entityId: 'session-shared',
        worktreeId: SHARED_WT,
        agentSessionAgent: 'claude',
        label: 'Local Claude'
      }),
      executionHostId: 'local' as const
    }
    const remoteOtherSession = {
      ...makeStructuredChatTab({
        id: 'tab-remote-other',
        entityId: 'session-other',
        worktreeId: SHARED_WT,
        agentSessionAgent: 'claude',
        label: 'Remote Other'
      }),
      executionHostId: 'runtime:env-1' as const
    }
    useAppStore.setState({
      unifiedTabsByWorktree: {
        [SHARED_WT]: [localTab, remoteOtherSession]
      }
    })

    // Clicking a remote card whose sessionId has no remote tab must NOT pick the local same-ID tab or fall back to terminal reveal.
    expect(
      revealDashboardAgent({
        repoId: 'repo-1',
        worktreeId: SHARED_WT,
        executionHostId: 'runtime:env-1',
        tabId: 'tab-shared',
        leafId: null,
        sessionId: 'session-shared'
      })
    ).toBe(false)
    expect(activateStructuredAgentSessionTab).not.toHaveBeenCalled()
    expect(revealTerminalPane).not.toHaveBeenCalled()

    // Once a matching remote tab for (runtime:env-1, session-shared) exists, it activates THAT tab even when tabId is synthetic.
    const remoteMatchingTab = {
      ...makeStructuredChatTab({
        id: 'tab-remote-real',
        entityId: 'session-shared',
        worktreeId: SHARED_WT,
        agentSessionAgent: 'claude',
        label: 'Remote Claude'
      }),
      executionHostId: 'runtime:env-1' as const
    }
    useAppStore.setState({
      unifiedTabsByWorktree: {
        [SHARED_WT]: [localTab, remoteOtherSession, remoteMatchingTab]
      }
    })
    expect(
      revealDashboardAgent({
        repoId: 'repo-1',
        worktreeId: SHARED_WT,
        executionHostId: 'runtime:env-1',
        tabId: 'structured-agent-session-session-shared',
        leafId: null,
        sessionId: 'session-shared'
      })
    ).toBe(true)
    expect(activateAndRevealWorkspace).toHaveBeenCalledWith(SHARED_WT, {
      executionHostId: 'runtime:env-1'
    })
    expect(activateStructuredAgentSessionTab).toHaveBeenCalledWith({
      worktreeId: SHARED_WT,
      tabId: 'tab-remote-real',
      target: { kind: 'environment', environmentId: 'env-1' },
      flashPane: true
    })
  })
})
