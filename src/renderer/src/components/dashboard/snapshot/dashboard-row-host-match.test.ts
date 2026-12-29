import { describe, expect, it } from 'vitest'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import { toRemoteRuntimePtyId } from '../../../../../shared/remote-runtime/remote-runtime-pty-id'
import { toAppSshPtyId } from '../../../../../shared/remote-runtime/ssh/ssh-pty-id'
import { makeStructuredChatTab } from '@/store/slices/tabs/tab-group.test-fixture'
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

function makeSnapshotState(
  entry: AgentStatusEntry,
  overrides: Partial<DashboardSnapshotInput> = {}
): DashboardSnapshotInput {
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
    chatNames: new Map(),
    ...overrides
  } as unknown as DashboardSnapshotInput
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: projection.prepare reads only these store slices in tests.
  statuses.projection.prepare(state as never, [], [], true)()
  return state
}

function makeSshAndRuntimeState(
  entry: AgentStatusEntry,
  overrides: Partial<DashboardSnapshotInput> = {}
): DashboardSnapshotInput {
  return makeSnapshotState(entry, {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildDashboardSnapshot reads only these folderWorkspace fields in tests.
    folderWorkspaces: [
      {
        id: 'home-ada',
        name: 'Ada SSH',
        folderPath: '/tmp/ada-ssh',
        projectGroupId: 'pg-ssh',
        executionHostId: 'ssh:env-1',
        connectionId: 'env-1'
      },
      {
        id: 'home-ada',
        name: 'Ada Runtime',
        folderPath: '/tmp/ada-runtime',
        projectGroupId: 'pg-runtime',
        executionHostId: 'runtime:env-1'
      }
    ] as unknown as DashboardSnapshotInput['folderWorkspaces'],
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildDashboardSnapshot reads only these projectGroup fields in tests.
    projectGroups: [
      { id: 'pg-ssh', name: 'SSH Bots', executionHostId: 'ssh:env-1', connectionId: 'env-1' },
      { id: 'pg-runtime', name: 'Runtime Bots', executionHostId: 'runtime:env-1' }
    ] as unknown as DashboardSnapshotInput['projectGroups'],
    ...overrides
  })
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

  it('resolves host strictly by tabId / PTY / explicit connection without letting a first bare or other-tabId tab override provenance', () => {
    const bareFirstTab = makeStructuredChatTab({
      id: 'tab-local-first',
      entityId: 'session-ada',
      worktreeId: SHARED_HOME,
      agentSessionAgent: 'claude',
      label: 'Claude'
    })
    const localFirstTab = {
      ...bareFirstTab,
      executionHostId: 'local' as const
    }
    const remoteSecondTab = {
      ...makeStructuredChatTab({
        id: 'tab-remote-second',
        entityId: 'session-ada',
        worktreeId: SHARED_HOME,
        agentSessionAgent: 'claude',
        label: 'Claude'
      }),
      executionHostId: 'runtime:env-1' as const
    }

    // First bare same-key tab must never mask the matching tabId's remote host.
    const byTabId = buildDashboardSnapshot(
      makeSnapshotState(makeEntry({ tabId: 'tab-remote-second', connectionId: undefined }), {
        unifiedTabsByWorktree: { [SHARED_HOME]: [bareFirstTab, remoteSecondTab] }
      }),
      1000
    )
    expect(byTabId.cards).toHaveLength(1)
    expect(byTabId.cards[0]?.executionHostId).toBe('runtime:env-1')

    // First local tab with a different tabId must never override an entry's explicit remote connectionId or PTY host.
    const byExplicitConn = buildDashboardSnapshot(
      makeSnapshotState(
        makeEntry({
          tabId: 'tab-remote-other',
          connectionId: 'runtime:env-1',
          terminalHandle: toRemoteRuntimePtyId('pty-1', 'env-1')
        }),
        {
          unifiedTabsByWorktree: { [SHARED_HOME]: [localFirstTab] }
        }
      ),
      1000
    )
    expect(byExplicitConn.cards).toHaveLength(1)
    expect(byExplicitConn.cards[0]?.executionHostId).toBe('runtime:env-1')

    // Conflicting host evidence on the same tab (tab says local, connectionId says runtime:env-1) refuses projection.
    const conflicting = buildDashboardSnapshot(
      makeSnapshotState(
        makeEntry({
          tabId: 'tab-local-first',
          connectionId: 'runtime:env-1'
        }),
        {
          unifiedTabsByWorktree: { [SHARED_HOME]: [localFirstTab] }
        }
      ),
      1000
    )
    expect(conflicting.cards).toEqual([])
  })

  it('distinguishes ssh:<env> vs runtime:<env> sharing the same environment ID and refuses ambiguous or conflicting evidence', () => {
    // Explicit ssh:env-1 emits ONLY 1 SSH card.
    const sshOnly = buildDashboardSnapshot(
      makeSshAndRuntimeState(makeEntry({ connectionId: 'ssh:env-1' })),
      1000
    )
    expect(sshOnly.cards).toHaveLength(1)
    expect(sshOnly.cards[0]?.executionHostId).toBe('ssh:env-1')

    // Explicit runtime:env-1 emits ONLY 1 runtime card.
    const runtimeOnly = buildDashboardSnapshot(
      makeSshAndRuntimeState(makeEntry({ connectionId: 'runtime:env-1' })),
      1000
    )
    expect(runtimeOnly.cards).toHaveLength(1)
    expect(runtimeOnly.cards[0]?.executionHostId).toBe('runtime:env-1')

    // Bare connectionId 'env-1' without disambiguating tab/PTY refuses projection (never spawns 2 cards).
    const ambiguousBare = buildDashboardSnapshot(
      makeSshAndRuntimeState(makeEntry({ connectionId: 'env-1' })),
      1000
    )
    expect(ambiguousBare.cards).toEqual([])

    // Bare connectionId 'env-1' disambiguated by runtime PTY emits ONLY 1 runtime card.
    const disambiguatedRuntime = buildDashboardSnapshot(
      makeSshAndRuntimeState(
        makeEntry({
          connectionId: 'env-1',
          terminalHandle: toRemoteRuntimePtyId('pty-r', 'env-1')
        })
      ),
      1000
    )
    expect(disambiguatedRuntime.cards).toHaveLength(1)
    expect(disambiguatedRuntime.cards[0]?.executionHostId).toBe('runtime:env-1')

    // Conflicting PTY (SSH) vs explicit connectionId (runtime) refuses projection.
    const schemeConflict = buildDashboardSnapshot(
      makeSshAndRuntimeState(
        makeEntry({
          connectionId: 'runtime:env-1',
          terminalHandle: toAppSshPtyId('env-1', 'pty-s')
        })
      ),
      1000
    )
    expect(schemeConflict.cards).toEqual([])
  })
})
