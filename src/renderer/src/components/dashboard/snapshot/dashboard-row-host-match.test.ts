import { describe, expect, it } from 'vitest'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { buildDashboardSnapshot, type DashboardSnapshotInput } from './build-dashboard-snapshot'

const SHARED_HOME = folderWorkspaceKey('home-ada')
const PANE = chatPaneKey('session-ada')

function makeEntry(over: Partial<AgentStatusEntry> = {}): AgentStatusEntry {
  const now = Date.now()
  return {
    paneKey: PANE,
    worktreeId: SHARED_HOME,
    state: 'working',
    prompt: 'Audit local work',
    updatedAt: now,
    stateStartedAt: now,
    agentType: 'claude',
    model: 'claude-opus-4',
    connectionId: null,
    stateHistory: [],
    ...over
  }
}

function makeSnapshotState(entry: AgentStatusEntry): DashboardSnapshotInput {
  const statuses = acceptedAgentStatuses([[entry.paneKey, entry]])
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildDashboardSnapshot reads only these store slices in tests.
  const state = {
    repos: [],
    worktreesByRepo: {},
    folderWorkspaces: [
      {
        id: 'home-ada',
        name: 'Ada',
        folderPath: '/tmp/ada-local',
        projectGroupId: 'pg-local',
        executionHostId: 'local'
      },
      {
        id: 'home-ada',
        name: 'Ada',
        folderPath: '/tmp/ada-remote',
        projectGroupId: 'pg-remote',
        executionHostId: 'runtime:env-1'
      }
    ],
    projectGroups: [
      { id: 'pg-local', name: 'Bots' },
      { id: 'pg-remote', name: 'Remote Bots', executionHostId: 'runtime:env-1' }
    ],
    tabsByWorktree: {},
    unifiedTabsByWorktree: {},
    agentStatusByPaneKey: statuses,
    paneForegroundAgentByPaneKey: {},
    sleepingAgentSessionsByPaneKey: {},
    agentStatusEpoch: 1,
    activeWorktreeId: null,
    activeTabId: null,
    migrationUnsupportedByPtyId: {},
    runtimeAgentOrchestrationByPaneKey: {},
    remoteAgentOrchestrationByHost: {},
    terminalLayoutsByTabId: {},
    ptyIdsByTabId: {},
    runtimePaneTitlesByTabId: {},
    acknowledgedAgentsByPaneKey: {},
    settings: {},
    chatNames: new Map()
  } as unknown as DashboardSnapshotInput
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: projection.prepare reads only these store slices in tests.
  statuses.projection.prepare(state as never, [], [], true)()
  return state
}

describe('buildDashboardSnapshot host-qualified row isolation', () => {
  it('emits only 1 local card and never mirrors local activity onto a remote workspace sharing the same worktreeId', () => {
    const state = makeSnapshotState(makeEntry({ connectionId: null }))
    const snapshot = buildDashboardSnapshot(state, 1000)
    expect(snapshot.cards).toHaveLength(1)
    expect(snapshot.cards[0]).toMatchObject({
      paneKey: PANE,
      worktreeId: SHARED_HOME,
      executionHostId: 'local',
      dotState: 'working'
    })
  })

  it('emits only 1 remote card when a remote entry shares a worktreeId with local', () => {
    const state = makeSnapshotState(makeEntry({ connectionId: 'env-1' }))
    const snapshot = buildDashboardSnapshot(state, 1000)
    expect(snapshot.cards).toHaveLength(1)
    expect(snapshot.cards[0]).toMatchObject({
      paneKey: PANE,
      worktreeId: SHARED_HOME,
      executionHostId: 'runtime:env-1',
      dotState: 'working'
    })
  })

  it('refuses to mirror an ambiguous host-less status entry when multiple hosts share the same worktreeId', () => {
    const state = makeSnapshotState(makeEntry({ connectionId: undefined }))
    const snapshot = buildDashboardSnapshot(state, 1000)
    expect(snapshot.cards).toEqual([])
  })
})
