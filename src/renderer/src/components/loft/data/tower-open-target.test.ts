import { beforeEach, describe, expect, it, vi } from 'vitest'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import { towerCardSessionId, type TowerCardSession } from './tower-card-rows'

const mocks = vi.hoisted(() => ({
  revealDashboardAgent: vi.fn(() => false),
  activateAndRevealWorkspace: vi.fn(),
  openExistingStructuredSession: vi.fn(async () => 'activated'),
  structuredAgentSessionTargetForHost: vi.fn((hostId: unknown) =>
    hostId === 'runtime:env-1' ? { kind: 'environment', environmentId: 'env-1' } : null
  )
}))

vi.mock('@/components/dashboard/navigation/reveal-dashboard-agent', () => ({
  revealDashboardAgent: mocks.revealDashboardAgent
}))
vi.mock('@/lib/workspace/activation/worktree-activation', () => ({
  activateAndRevealWorkspace: mocks.activateAndRevealWorkspace
}))
vi.mock('@/lib/agent-session/open/open-existing-structured-session', () => ({
  openExistingStructuredSession: mocks.openExistingStructuredSession
}))
vi.mock('@/runtime/native-chat/session-ownership/structured-agent-session-owner', () => ({
  structuredAgentSessionTargetForHost: mocks.structuredAgentSessionTargetForHost
}))
vi.mock('@/components/bots/bot-session-open', () => ({ openBotSession: vi.fn() }))
vi.mock('@/lib/bot-group-catalog', () => ({ openBotGroup: vi.fn(async () => {}) }))
vi.mock('@/lib/bot-home-open', () => ({ openBotHome: vi.fn(() => true) }))
vi.mock('../office-state', () => ({ revealSession: vi.fn(() => false) }))

import { openTowerTarget } from './tower-open-target'

const remoteWorkerEntry: TowerCardSession = {
  hostId: 'runtime:env-1',
  botName: null,
  chatSessionId: 'worker-chat-1',
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: openTowerTarget reads only these card fields.
  card: {
    paneKey: chatPaneKey('worker-chat-1'),
    repoId: 'repo-1',
    worktreeId: 'repo-1::/wt-remote',
    tabId: 'tab-remote-1',
    leafId: null,
    executionHostId: 'runtime:env-1'
  } as unknown as DashboardCard
}

describe('openTowerTarget tabless remote worker navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.revealDashboardAgent.mockReturnValue(false)
    mocks.openExistingStructuredSession.mockResolvedValue('activated')
  })

  it('switches workspace on the remote host before opening a tabless remote worker chat', () => {
    mocks.activateAndRevealWorkspace.mockReturnValue({ primaryTabId: null })
    const id = towerCardSessionId(remoteWorkerEntry)

    expect(openTowerTarget(id, new Map(), [], [remoteWorkerEntry], [])).toBe(true)
    expect(mocks.activateAndRevealWorkspace).toHaveBeenCalledWith('repo-1::/wt-remote', {
      executionHostId: 'runtime:env-1',
      providesInitialSurface: true
    })
    expect(mocks.openExistingStructuredSession).toHaveBeenCalledWith(
      { workspaceId: 'repo-1::/wt-remote', sessionId: 'worker-chat-1' },
      expect.objectContaining({
        target: { kind: 'environment', environmentId: 'env-1' }
      })
    )
    expect(mocks.activateAndRevealWorkspace.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.openExistingStructuredSession.mock.invocationCallOrder[0]
    )
  })

  it('returns false after a single activation attempt and skips opening the chat when workspace activation fails', () => {
    mocks.activateAndRevealWorkspace.mockReturnValue(false)
    const id = towerCardSessionId(remoteWorkerEntry)

    expect(openTowerTarget(id, new Map(), [], [remoteWorkerEntry], [])).toBe(false)
    expect(mocks.activateAndRevealWorkspace).toHaveBeenCalledTimes(1)
    expect(mocks.activateAndRevealWorkspace).toHaveBeenCalledWith('repo-1::/wt-remote', {
      executionHostId: 'runtime:env-1',
      providesInitialSurface: true
    })
    expect(mocks.openExistingStructuredSession).not.toHaveBeenCalled()
  })

  it('falls back to a single workspace activation attempt when host has no structured session target', () => {
    mocks.structuredAgentSessionTargetForHost.mockReturnValueOnce(null)
    mocks.activateAndRevealWorkspace.mockReturnValue(false)
    const id = towerCardSessionId(remoteWorkerEntry)

    expect(openTowerTarget(id, new Map(), [], [remoteWorkerEntry], [])).toBe(false)
    expect(mocks.activateAndRevealWorkspace).toHaveBeenCalledTimes(1)
    expect(mocks.activateAndRevealWorkspace).toHaveBeenCalledWith('repo-1::/wt-remote', {
      executionHostId: 'runtime:env-1'
    })
    expect(mocks.openExistingStructuredSession).not.toHaveBeenCalled()
  })
})
