import { describe, expect, it } from 'vitest'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import { toRemoteRuntimePtyId } from '../../../../../shared/remote-runtime/remote-runtime-pty-id'
import { toAppSshPtyId } from '../../../../../shared/remote-runtime/ssh/ssh-pty-id'
import { makePaneKey } from '../../../../../shared/workspace-layout/stable-pane-id'
import { makeStructuredChatTab } from '@/store/slices/tabs/tab-group.test-fixture'
import { makeTab } from '@/store/terminals/testing/terminal-tab.test-fixture'
import {
  mergeWorktreesForHost,
  withRepoHostOwnership,
  worktreeHostMatchOptions
} from '@/store/slices/worktrees/listing/worktree-host-ownership'
import { mergeFetchedReposForHost } from '@/store/repos/repo-catalog-identity'
import { adoptEndpointRepo } from '../../../../../shared/project/catalog/endpoint-catalog-adoption'
import type { Repo } from '../../../../../shared/repository/repo-types'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { buildDashboardSnapshot, type DashboardSnapshotInput } from './build-dashboard-snapshot'
import { collectActiveDashboardWorkspaces } from './dashboard-snapshot-workspaces'
import {
  buildTowerCardRows,
  towerTablessCardSessions
} from '@/components/loft/data/tower-card-rows'
import { selectTowerEntryFacts } from '@/components/loft/data/use-tower-entry-facts'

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

  it('keeps 1 live card for a verified paired-HUB SSH + runtime worktree while rejecting unverified or non-unique cross-scheme collisions', () => {
    const wtId = 'repo-hub::/srv/project'
    const leafId = '11111111-1111-4111-8111-111111111111'
    const paneKey = makePaneKey('tab-ssh', leafId)
    const rawPairedWorktree: {
      id: string
      repoId: string
      path: string
      displayName: string
      branch: string
      head: string
      isBare: boolean
      isMainWorktree: boolean
      hostId: 'ssh:box-1'
      runtimeOwnerEnvironmentId?: string
    } = {
      id: wtId,
      repoId: 'repo-hub',
      path: '/srv/project',
      displayName: 'main',
      branch: 'main',
      head: 'abc123',
      isBare: false,
      isMainWorktree: true,
      hostId: 'ssh:box-1'
    }
    const pairedWorktree = withRepoHostOwnership(rawPairedWorktree, 'runtime:hub-1')
    expect(pairedWorktree.hostId).toBe('ssh:box-1')
    expect(pairedWorktree.runtimeOwnerEnvironmentId).toBe('hub-1')

    const makePairedState = (
      entry: AgentStatusEntry,
      overrides: Partial<DashboardSnapshotInput> = {}
    ): DashboardSnapshotInput =>
      makeSnapshotState(entry, {
        folderWorkspaces: [],
        projectGroups: [],
        tabsByWorktree: {
          [wtId]: [makeTab({ id: 'tab-ssh', worktreeId: wtId })]
        },
        terminalLayoutsByTabId: {
          'tab-ssh': {
            root: { type: 'leaf', leafId },
            activeLeafId: leafId,
            expandedLeafId: null
          }
        },
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildDashboardSnapshot reads only these repo fields in tests.
        repos: [
          {
            id: 'repo-hub',
            displayName: 'Hub Repo',
            path: '/srv/project',
            executionHostId: 'runtime:hub-1'
          }
        ] as unknown as DashboardSnapshotInput['repos'],
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildDashboardSnapshot reads only these worktree fields in tests.
        worktreesByRepo: {
          'repo-hub': [pairedWorktree]
        } as unknown as DashboardSnapshotInput['worktreesByRepo'],
        ...overrides
      })

    // Legitimate paired-HUB SSH transport (bare or explicit ssh:box-1) + runtime:hub-1 PTY emits 1 card.
    const bareSshWithHubPty = buildDashboardSnapshot(
      makePairedState(
        makeEntry({
          paneKey,
          worktreeId: wtId,
          connectionId: 'box-1',
          terminalHandle: toRemoteRuntimePtyId('pty-hub', 'hub-1')
        })
      ),
      1000
    )
    expect(bareSshWithHubPty.cards).toHaveLength(1)
    expect(bareSshWithHubPty.cards[0]).toMatchObject({
      paneKey,
      worktreeId: wtId,
      executionHostId: 'ssh:box-1',
      dotState: 'working'
    })

    const explicitSshWithHubPty = buildDashboardSnapshot(
      makePairedState(
        makeEntry({
          paneKey,
          worktreeId: wtId,
          connectionId: 'ssh:box-1',
          terminalHandle: toRemoteRuntimePtyId('pty-hub', 'hub-1')
        })
      ),
      1000
    )
    expect(explicitSshWithHubPty.cards).toHaveLength(1)
    expect(explicitSshWithHubPty.cards[0]?.executionHostId).toBe('ssh:box-1')

    // Same-ID paired-HUB binding (ssh:env-1 via runtime:env-1) also emits 1 card when verified on the worktree.
    const sameIdPaired = withRepoHostOwnership(
      { ...pairedWorktree, hostId: 'ssh:env-1' as const, runtimeOwnerEnvironmentId: undefined },
      'runtime:env-1'
    )
    const sameIdPairedSnap = buildDashboardSnapshot(
      makePairedState(
        makeEntry({
          paneKey,
          worktreeId: wtId,
          connectionId: 'ssh:env-1',
          terminalHandle: toRemoteRuntimePtyId('pty-same', 'env-1')
        }),
        {
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
          repos: [
            {
              id: 'repo-hub',
              displayName: 'Hub Repo',
              path: '/srv/project',
              executionHostId: 'runtime:env-1'
            }
          ] as unknown as DashboardSnapshotInput['repos'],
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
          worktreesByRepo: {
            'repo-hub': [sameIdPaired]
          } as unknown as DashboardSnapshotInput['worktreesByRepo']
        }
      ),
      1000
    )
    expect(sameIdPairedSnap.cards).toHaveLength(1)
    expect(sameIdPairedSnap.cards[0]?.executionHostId).toBe('ssh:env-1')

    // Negative control 1: explicit local or unrelated host on the paired worktree still drops to 0.
    expect(
      buildDashboardSnapshot(
        makePairedState(makeEntry({ paneKey, worktreeId: wtId, connectionId: null })),
        1000
      ).cards
    ).toEqual([])
    expect(
      buildDashboardSnapshot(
        makePairedState(
          makeEntry({
            paneKey,
            worktreeId: wtId,
            connectionId: 'ssh:box-1',
            terminalHandle: toRemoteRuntimePtyId('pty-other', 'hub-other')
          })
        ),
        1000
      ).cards
    ).toEqual([])

    // Negative control 2: single non-paired runtime:env-1 worktree (no SSH binding) refuses ssh:env-1 evidence.
    const nonPairedRuntimeSnap = buildDashboardSnapshot(
      makePairedState(
        makeEntry({
          paneKey,
          worktreeId: wtId,
          connectionId: 'ssh:env-1',
          terminalHandle: toRemoteRuntimePtyId('pty-r', 'env-1')
        }),
        {
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
          repos: [
            {
              id: 'repo-hub',
              displayName: 'Runtime Repo',
              path: '/srv/project',
              executionHostId: 'runtime:env-1'
            }
          ] as unknown as DashboardSnapshotInput['repos'],
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
          worktreesByRepo: {
            'repo-hub': [
              { ...pairedWorktree, hostId: 'runtime:env-1', runtimeOwnerEnvironmentId: 'env-1' }
            ]
          } as unknown as DashboardSnapshotInput['worktreesByRepo']
        }
      ),
      1000
    )
    expect(nonPairedRuntimeSnap.cards).toEqual([])

    // Negative control 3: non-unique paired-HUB binding (another workspace also claims runtime:hub-1 for wtId) refuses cross-scheme match.
    const nonUniquePairedSnap = buildDashboardSnapshot(
      makePairedState(
        makeEntry({
          paneKey,
          worktreeId: wtId,
          connectionId: 'ssh:box-1',
          terminalHandle: toRemoteRuntimePtyId('pty-hub', 'hub-1')
        }),
        {
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
          repos: [
            {
              id: 'repo-hub',
              displayName: 'Hub Repo',
              path: '/srv/project',
              executionHostId: 'runtime:hub-1'
            },
            {
              id: 'repo-dup',
              displayName: 'Dup Repo',
              path: '/srv/project',
              executionHostId: 'runtime:hub-1'
            }
          ] as unknown as DashboardSnapshotInput['repos'],
          // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
          worktreesByRepo: {
            'repo-hub': [pairedWorktree],
            'repo-dup': [
              {
                ...pairedWorktree,
                repoId: 'repo-dup',
                hostId: 'runtime:hub-1',
                runtimeOwnerEnvironmentId: 'hub-1'
              }
            ]
          } as unknown as DashboardSnapshotInput['worktreesByRepo']
        }
      ),
      1000
    )
    expect(nonUniquePairedSnap.cards).toEqual([])
  })

  it('preserves 1 Dashboard card, 1 Tower card, and remote entry facts when production catalog merge combines local + paired-HUB repos sharing the same repo ID', () => {
    const sharedRepoId = 'repo-shared'
    const localWtId = `${sharedRepoId}::/tmp/local/project`
    const hubWtId = `${sharedRepoId}::/srv/remote/project`
    const leafId = '22222222-2222-4222-8222-222222222222'
    const paneKey = makePaneKey('tab-hub-ssh', leafId)

    // Real production repo adoption + catalog merge: local repo and paired-HUB repo share the same repo.id.
    const makeRepo = (over: Partial<Repo> & Pick<Repo, 'id' | 'displayName' | 'path'>): Repo => ({
      badgeColor: '#000000',
      addedAt: 1,
      ...over
    })
    const localRepo = adoptEndpointRepo(
      { kind: 'local' },
      makeRepo({
        id: sharedRepoId,
        displayName: 'Shared Local',
        path: '/tmp/local/project'
      })
    )
    const hubRepo = adoptEndpointRepo(
      { kind: 'environment', environmentId: 'hub-1' },
      makeRepo({
        id: sharedRepoId,
        displayName: 'Shared Hub',
        path: '/srv/remote/project',
        connectionId: 'box-1'
      })
    )
    const mergedRepos = mergeFetchedReposForHost([localRepo], [hubRepo], 'runtime:hub-1')
    expect(mergedRepos).toHaveLength(2)

    // Real production worktree host-ownership + mergeWorktreesForHost into the shared worktreesByRepo[sharedRepoId].
    const localWorktree = {
      id: localWtId,
      repoId: sharedRepoId,
      path: '/tmp/local/project',
      displayName: 'main',
      branch: 'main',
      head: 'aaa111',
      isBare: false,
      isMainWorktree: true
    }
    const pairedHubWorktree = withRepoHostOwnership(
      {
        id: hubWtId,
        repoId: sharedRepoId,
        path: '/srv/remote/project',
        displayName: 'hub-main',
        branch: 'main',
        head: 'bbb222',
        isBare: false,
        isMainWorktree: true,
        hostId: 'ssh:box-1' as const
      },
      'runtime:hub-1'
    )
    const afterLocal = mergeWorktreesForHost(
      undefined,
      [localWorktree],
      'local',
      worktreeHostMatchOptions({ repos: [...mergedRepos] }, sharedRepoId, 'local')
    )
    const mergedWorktrees = mergeWorktreesForHost(
      afterLocal,
      [pairedHubWorktree],
      'runtime:hub-1',
      worktreeHostMatchOptions({ repos: [...mergedRepos] }, sharedRepoId, 'runtime:hub-1')
    )
    expect(mergedWorktrees).toHaveLength(2)

    const hubEntry = makeEntry({
      paneKey,
      worktreeId: hubWtId,
      tabId: 'tab-hub-ssh',
      connectionId: 'ssh:box-1',
      terminalHandle: toRemoteRuntimePtyId('pty-hub-shared', 'hub-1'),
      model: 'claude-opus-4-1',
      orchestration: {
        taskId: 'task-shared-hub',
        dispatchId: 'ctx_shared_repo_hub',
        dispatchStatus: 'dispatched',
        attention: { requiresAction: true, categories: ['approval'] }
      }
    })
    const snapshotState = makeSnapshotState(hubEntry, {
      folderWorkspaces: [],
      projectGroups: [],
      tabsByWorktree: {
        [hubWtId]: [makeTab({ id: 'tab-hub-ssh', worktreeId: hubWtId })]
      },
      terminalLayoutsByTabId: {
        'tab-hub-ssh': {
          root: { type: 'leaf', leafId },
          activeLeafId: leafId,
          expandedLeafId: null
        }
      },
      repos: [...mergedRepos],
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildDashboardSnapshot reads only these worktree fields in tests.
      worktreesByRepo: {
        [sharedRepoId]: mergedWorktrees
      } as unknown as DashboardSnapshotInput['worktreesByRepo']
    })

    // Each worktree associates with ONLY its owning repo entry (no double-counting).
    const activeWorkspaces = collectActiveDashboardWorkspaces(snapshotState, true)
    expect(activeWorkspaces.map((ws) => [ws.worktree.id, ws.repo?.displayName])).toEqual([
      [localWtId, 'Shared Local'],
      [hubWtId, 'Shared Hub']
    ])

    // Dashboard emits exactly 1 card on ssh:box-1.
    const snapshot = buildDashboardSnapshot(snapshotState, 1000)
    expect(snapshot.cards).toHaveLength(1)
    expect(snapshot.cards[0]).toMatchObject({
      paneKey,
      worktreeId: hubWtId,
      executionHostId: 'ssh:box-1',
      dotState: 'working'
    })

    // Tower projects 1 card and resolves remote entry facts cleanly.
    const towerCard = {
      ...snapshot.cards[0],
      parentPaneKey: chatPaneKey('bot-group-member-ada')
    }
    const towerEntries = towerTablessCardSessions([towerCard], [], [], [])
    expect(towerEntries).toHaveLength(1)
    const facts = selectTowerEntryFacts(
      [
        {
          hostId: 'ssh:box-1',
          paneKey,
          tabId: 'tab-hub-ssh',
          worktreeId: hubWtId,
          verifiedHost: true
        }
      ],
      new Map([[paneKey, hubEntry]]),
      undefined,
      {
        repos: [...mergedRepos],
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: selectTowerEntryFacts reads only these worktree fields in tests.
        worktreesByRepo: {
          [sharedRepoId]: mergedWorktrees
        } as unknown as DashboardSnapshotInput['worktreesByRepo']
      }
    )
    const [towerRow] = buildTowerCardRows(towerEntries, facts)
    expect(towerRow?.view).toMatchObject({
      status: 'needs-input',
      model: 'claude-opus-4-1'
    })
    expect(towerRow?.dispatchId).toBe('ctx_shared_repo_hub')

    // Negative control: two distinct paired bindings on the same worktreeId sharing runtime:hub-1 are still rejected.
    const conflictingHubRepo = adoptEndpointRepo(
      { kind: 'environment', environmentId: 'hub-1' },
      makeRepo({
        id: 'repo-conflict',
        displayName: 'Conflict Hub',
        path: '/srv/remote/project',
        connectionId: 'box-2'
      })
    )
    const conflictingWorktree = withRepoHostOwnership(
      {
        ...pairedHubWorktree,
        repoId: 'repo-conflict',
        hostId: 'ssh:box-2' as const,
        runtimeOwnerEnvironmentId: undefined
      },
      'runtime:hub-1'
    )
    const conflictingState = makeSnapshotState(hubEntry, {
      folderWorkspaces: [],
      projectGroups: [],
      tabsByWorktree: {
        [hubWtId]: [makeTab({ id: 'tab-hub-ssh', worktreeId: hubWtId })]
      },
      terminalLayoutsByTabId: {
        'tab-hub-ssh': {
          root: { type: 'leaf', leafId },
          activeLeafId: leafId,
          expandedLeafId: null
        }
      },
      repos: [...mergedRepos, conflictingHubRepo],
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildDashboardSnapshot reads only these worktree fields in tests.
      worktreesByRepo: {
        [sharedRepoId]: mergedWorktrees,
        'repo-conflict': [conflictingWorktree]
      } as unknown as DashboardSnapshotInput['worktreesByRepo']
    })
    expect(buildDashboardSnapshot(conflictingState, 1000).cards).toEqual([])
  })
})
