import { describe, expect, it, vi } from 'vitest'
import { botRefKey } from '@/lib/bot-hosts'
import { withRepoHostOwnership } from '@/store/slices/worktrees/listing/worktree-host-ownership'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import { toRemoteRuntimePtyId } from '../../../../../shared/remote-runtime/remote-runtime-pty-id'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotGroup } from '../../../../../shared/bots/bot-group-record-schema'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import {
  buildTowerCardRows,
  openTowerCardSession,
  towerTablessCardSessions
} from './tower-card-rows'
import { sessionCandidates } from './tower-candidates'
import { towerEntryFactKey, towerEntryMatchesHost } from './tower-entry-facts'
import { selectTowerEntryFacts } from './use-tower-entry-facts'
import { assignTowerSessions } from './tower-ownership'
import { towerRoomSessions } from './tower-room-rows'

const ADA_HOME = folderWorkspaceKey('home-ada')

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests read only these Bot fields.
const ada = { id: 'a', name: 'Ada', hostId: 'local', folderWorkspaceId: 'home-ada' } as Bot
const botsByRef = new Map([[botRefKey(ada), ada]])

const officeGroup: BotGroup = {
  id: 'g-office',
  name: 'Office',
  hostId: 'local',
  revision: 1,
  folder: 'group-office',
  folderWorkspaceId: 'ws-office',
  createdAt: 1,
  members: [{ botId: 'a', sessionId: 'bot-group-member-ada' }],
  replyMode: { kind: 'all' },
  threads: []
}

const state = applyTowerIntent(
  emptyTowerState(),
  { type: 'add-bot', requestId: 'r', hostId: 'local', botId: 'a', name: 'Ada' },
  { now: 1, newId: () => 'mm-a' }
).state

function card(over: Partial<DashboardCard>): DashboardCard {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: card projection reads only these fields.
  return {
    paneKey: 'pane-default',
    agentType: 'antigravity',
    bucket: 'working',
    dotState: 'working',
    unseen: false,
    task: 'Working task',
    repoId: 'repo-1',
    worktreeId: 'repo-1::/wt',
    tabId: 'tab-1',
    leafId: null,
    repoName: 'agent-loft-desktop',
    worktreeName: 'worker-wt',
    executionHostId: 'local',
    statusUpdatedAt: 100,
    ...over
  } as DashboardCard
}

describe('tabless dashboard cards', () => {
  it('projects background bot chats and closed-tab/other-window workers, deduplicates covered cards, and never leaks into sessionCandidates', () => {
    const bgBotCard = card({
      paneKey: chatPaneKey('bg-auto-run-1'),
      worktreeId: ADA_HOME,
      task: 'Nightly triage',
      repoName: 'Ada',
      worktreeName: 'Ada'
    })
    const officeSeatCard = card({
      paneKey: chatPaneKey('bot-group-member-ada'),
      worktreeId: ADA_HOME,
      task: 'Office turn'
    })
    const closedTabWorker = card({
      paneKey: chatPaneKey('worker-closed-tab'),
      worktreeId: 'repo-1::/wt-worker',
      parentPaneKey: chatPaneKey('bot-group-member-ada'),
      task: 'Run audit'
    })
    const nestedWorker = card({
      paneKey: chatPaneKey('worker-nested'),
      worktreeId: 'repo-1::/wt-subworker',
      parentPaneKey: chatPaneKey('worker-closed-tab'),
      task: 'Sub-worker check'
    })
    const unownedTablessWorker = card({
      paneKey: chatPaneKey('worker-outsider'),
      worktreeId: 'repo-1::/wt-outsider',
      parentPaneKey: chatPaneKey('unrelated-session'),
      task: 'Outside worker'
    })
    const unrelatedTablessChat = card({
      paneKey: chatPaneKey('other-window-chat'),
      worktreeId: 'repo-1::/wt-other',
      task: 'Other window manual chat'
    })
    const alreadyTabbedWorker = card({
      paneKey: chatPaneKey('worker-with-tab'),
      worktreeId: 'repo-1::/wt-tabbed',
      parentPaneKey: chatPaneKey('bot-group-member-ada'),
      task: 'Tabbed worker'
    })

    const allCards = [
      bgBotCard,
      officeSeatCard,
      closedTabWorker,
      nestedWorker,
      unownedTablessWorker,
      unrelatedTablessChat,
      alreadyTabbedWorker
    ]
    const roomEntries = towerRoomSessions([officeGroup], allCards, botsByRef)
    const projectionRows = [
      {
        card: alreadyTabbedWorker,
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: deduplication reads only entityId.
        tab: { entityId: 'worker-with-tab' } as never,
        target: {
          contentType: 'agent-session' as const,
          executionHostId: 'local' as const
        }
      }
    ]

    const extraEntries = towerTablessCardSessions(allCards, projectionRows, roomEntries, [ada])
    expect(extraEntries.map((e) => e.card.paneKey)).toEqual([
      bgBotCard.paneKey,
      closedTabWorker.paneKey,
      nestedWorker.paneKey,
      unownedTablessWorker.paneKey
    ])

    const extraRows = buildTowerCardRows(extraEntries, new Map())
    const owned = assignTowerSessions({
      members: state.members,
      botsByRef,
      groups: [officeGroup],
      rows: extraRows
    })
    expect(
      owned
        .get('mm-a')
        ?.map((r) => [r.entityId, r.view.origin, r.view.status])
        .sort()
    ).toEqual([
      ['bg-auto-run-1', 'home', 'running'],
      ['worker-closed-tab', 'worker', 'running'],
      ['worker-nested', 'worker', 'running']
    ])

    const ownedIds = new Set([...owned.values()].flatMap((list) => list.map((r) => r.view.id)))
    const candidates = sessionCandidates({
      state,
      bots: [ada],
      sessionRows: extraRows,
      groups: [officeGroup],
      ownedIds,
      agentLabel: (a) => a,
      formatEmployeeNo: (n) => `AL-${n}`
    })
    expect(candidates).toEqual([])
  })

  it('never backfills a stale bot-group-member-* card as a tabless Home card and keeps facts host-qualified', () => {
    const staleSeatCard = card({
      paneKey: chatPaneKey('bot-group-member-retired'),
      worktreeId: ADA_HOME,
      task: 'Old room turn'
    })
    const localWorker = card({
      paneKey: chatPaneKey('shared-worker'),
      worktreeId: 'repo-1::/wt-worker',
      parentPaneKey: chatPaneKey('bot-group-member-ada'),
      executionHostId: 'local'
    })
    const remoteWorker = card({
      paneKey: chatPaneKey('shared-worker'),
      worktreeId: 'repo-1::/wt-worker',
      parentPaneKey: chatPaneKey('bot-group-member-ada'),
      executionHostId: 'runtime:env-1'
    })

    const extra = towerTablessCardSessions(
      [staleSeatCard, localWorker, remoteWorker],
      [],
      [],
      [ada]
    )
    expect(extra.map((entry) => [entry.hostId, entry.card.paneKey])).toEqual([
      ['local', localWorker.paneKey],
      ['runtime:env-1', remoteWorker.paneKey]
    ])

    expect(towerEntryMatchesHost({ connectionId: null }, 'local')).toBe(true)
    expect(towerEntryMatchesHost({ connectionId: null }, 'runtime:env-1')).toBe(false)
    expect(towerEntryMatchesHost({ connectionId: 'runtime:env-1' }, 'runtime:env-1')).toBe(true)

    const facts = new Map([
      [
        towerEntryFactKey('local', localWorker.paneKey),
        {
          model: 'claude-opus-4',
          pendingInputOrApproval: true,
          dispatchId: 'ctx_local',
          dispatchStatus: 'dispatched',
          taskTitle: 'Local task'
        }
      ]
    ])
    const rows = buildTowerCardRows(extra, facts)
    const localRow = rows.find((r) => r.hostId === 'local')
    const remoteRow = rows.find((r) => r.hostId === 'runtime:env-1')
    expect(localRow?.view).toMatchObject({ model: 'claude-opus-4', status: 'needs-input' })
    expect(localRow?.dispatchId).toBe('ctx_local')
    expect(remoteRow?.view).toMatchObject({ model: null, status: 'running' })
    expect(remoteRow?.dispatchId).toBe(null)
  })

  it('routes non-Home side-chats to their chat session, Home to Home, and worker chats to openChatSession before workspace fallback', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: tests read only these Bot fields.
    const adaWithHome = { ...ada, chatSessionId: 'home-chat-ada' } as Bot
    const homeCard = card({
      paneKey: chatPaneKey('home-chat-ada'),
      worktreeId: ADA_HOME
    })
    const bgBotCard = card({
      paneKey: chatPaneKey('bg-auto-run-1'),
      worktreeId: ADA_HOME
    })
    const workerCard = card({
      paneKey: chatPaneKey('worker-closed-tab'),
      worktreeId: 'repo-1::/wt-worker',
      parentPaneKey: chatPaneKey('bot-group-member-ada'),
      executionHostId: 'runtime:env-1'
    })
    const [homeEntry, bgEntry, workerEntry] = towerTablessCardSessions(
      [homeCard, bgBotCard, workerCard],
      [],
      [],
      [adaWithHome]
    )

    const openBotHome = vi.fn(() => true)
    const openBotSession = vi.fn(() => true)
    const revealCard = vi.fn(() => false)
    const openChatSession = vi.fn(() => true)
    const activateWorkspace = vi.fn(() => true)

    // Home card opens Home.
    expect(
      openTowerCardSession(homeEntry, [adaWithHome], {
        openBotHome,
        openBotSession,
        revealCard,
        openChatSession,
        activateWorkspace
      })
    ).toBe(true)
    expect(openBotHome).toHaveBeenCalledWith(adaWithHome)

    // Non-Home side-chat card opens its actual chat session instead of Home.
    expect(
      openTowerCardSession(bgEntry, [adaWithHome], {
        openBotHome,
        openBotSession,
        revealCard,
        openChatSession,
        activateWorkspace
      })
    ).toBe(true)
    expect(openBotSession).toHaveBeenCalledWith(adaWithHome, 'bg-auto-run-1')

    // Tabless remote worker chat passes chatSessionId to revealCard, then opens the structured chat on its host.
    expect(
      openTowerCardSession(workerEntry, [adaWithHome], {
        openBotHome,
        openBotSession,
        revealCard,
        openChatSession,
        activateWorkspace
      })
    ).toBe(true)
    expect(revealCard).toHaveBeenCalledWith(workerCard, 'worker-closed-tab')
    expect(openChatSession).toHaveBeenCalledWith({
      hostId: 'runtime:env-1',
      worktreeId: 'repo-1::/wt-worker',
      sessionId: 'worker-closed-tab'
    })
    expect(activateWorkspace).not.toHaveBeenCalled()

    // When openChatSession fails, return false cleanly without retrying activateWorkspace a second time.
    openChatSession.mockReturnValueOnce(false)
    expect(
      openTowerCardSession(workerEntry, [adaWithHome], {
        openBotHome,
        openBotSession,
        revealCard,
        openChatSession,
        activateWorkspace
      })
    ).toBe(false)
    expect(activateWorkspace).not.toHaveBeenCalled()
  })

  it('preserves needs-input approval, real model, and dispatchId for a remote native structured session without connectionId', () => {
    const remotePane = chatPaneKey('remote-native-session')
    const remoteCard = card({
      paneKey: remotePane,
      worktreeId: 'repo-1::/wt-remote',
      parentPaneKey: chatPaneKey('bot-group-member-ada'),
      executionHostId: 'runtime:env-1',
      dotState: 'working',
      bucket: 'working'
    })
    const remoteStatusEntry: AgentStatusEntry = {
      paneKey: remotePane,
      worktreeId: 'repo-1::/wt-remote',
      tabId: 'tab-remote-native',
      state: 'working',
      prompt: 'Deploy release',
      updatedAt: 100,
      stateStartedAt: 100,
      agentType: 'claude',
      model: 'claude-opus-4-1',
      stateHistory: [],
      orchestration: {
        taskId: 'task-remote-1',
        dispatchId: 'ctx_remote_native',
        dispatchStatus: 'dispatched',
        attention: { requiresAction: true, categories: ['approval'] }
      }
    }
    const statuses = new Map<string, AgentStatusEntry>([[remotePane, remoteStatusEntry]])
    const facts = selectTowerEntryFacts(
      [
        {
          hostId: 'runtime:env-1',
          paneKey: remotePane,
          tabId: 'tab-remote-native',
          worktreeId: 'repo-1::/wt-remote',
          verifiedHost: true
        }
      ],
      statuses
    )
    const entries = towerTablessCardSessions([remoteCard], [], [], [ada])
    const [row] = buildTowerCardRows(entries, facts)
    expect(row?.view).toMatchObject({
      status: 'needs-input',
      model: 'claude-opus-4-1'
    })
    expect(row?.dispatchId).toBe('ctx_remote_native')

    // Still refuses explicit local entries against a remote verified target.
    const localFacts = selectTowerEntryFacts(
      [{ hostId: 'runtime:env-1', paneKey: remotePane, verifiedHost: true }],
      new Map<string, AgentStatusEntry>([
        [remotePane, { ...remoteStatusEntry, connectionId: null }]
      ])
    )
    expect(localFacts.size).toBe(0)

    // Refuses bare connectionId when ssh:<env> and runtime:<env> both request the same paneKey.
    expect(
      towerEntryMatchesHost({ connectionId: 'env-1' }, 'runtime:env-1', {
        candidateHostIds: ['ssh:env-1', 'runtime:env-1']
      })
    ).toBe(false)
    expect(
      towerEntryMatchesHost({ connectionId: 'ssh:env-1' }, 'runtime:env-1', {
        candidateHostIds: ['ssh:env-1', 'runtime:env-1']
      })
    ).toBe(false)
    expect(
      towerEntryMatchesHost({ connectionId: 'ssh:env-1' }, 'ssh:env-1', {
        candidateHostIds: ['ssh:env-1', 'runtime:env-1']
      })
    ).toBe(true)
  })

  it('resolves Tower entry facts for a verified paired-HUB SSH + runtime worktree and still rejects unverified cross-scheme collisions', () => {
    const wtId = 'repo-hub::/srv/worker'
    const paneKey = 'tab-ssh:leaf-1'
    const pairedWorktree = withRepoHostOwnership(
      {
        id: wtId,
        repoId: 'repo-hub',
        path: '/srv/worker',
        displayName: 'worker',
        branch: 'main',
        head: 'abc',
        isBare: false,
        isMainWorktree: true,
        hostId: 'ssh:box-1' as const
      },
      'runtime:hub-1'
    )
    const pairedEntry: AgentStatusEntry = {
      paneKey,
      worktreeId: wtId,
      tabId: 'tab-ssh',
      state: 'working',
      prompt: 'Run paired SSH audit',
      updatedAt: 200,
      stateStartedAt: 200,
      agentType: 'claude',
      model: 'claude-opus-4-1',
      connectionId: 'ssh:box-1',
      terminalHandle: toRemoteRuntimePtyId('pty-hub-1', 'hub-1'),
      stateHistory: [],
      orchestration: {
        taskId: 'task-paired-1',
        dispatchId: 'ctx_paired_ssh',
        dispatchStatus: 'dispatched',
        attention: { requiresAction: true, categories: ['approval'] }
      }
    }
    const workspaceState = {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
      repos: [
        {
          id: 'repo-hub',
          displayName: 'Hub Repo',
          path: '/srv/worker',
          executionHostId: 'runtime:hub-1'
        }
      ] as never,
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
      worktreesByRepo: { 'repo-hub': [pairedWorktree] } as never
    }
    const pairedCard = card({
      paneKey,
      worktreeId: wtId,
      parentPaneKey: chatPaneKey('bot-group-member-ada'),
      executionHostId: 'ssh:box-1',
      dotState: 'working',
      bucket: 'working'
    })
    const facts = selectTowerEntryFacts(
      [
        {
          hostId: 'ssh:box-1',
          paneKey,
          tabId: 'tab-ssh',
          worktreeId: wtId,
          verifiedHost: true
        }
      ],
      new Map([[paneKey, pairedEntry]]),
      undefined,
      workspaceState
    )
    const entries = towerTablessCardSessions([pairedCard], [], [], [ada])
    const [row] = buildTowerCardRows(entries, facts)
    expect(entries).toHaveLength(1)
    expect(row?.view).toMatchObject({
      status: 'needs-input',
      model: 'claude-opus-4-1'
    })
    expect(row?.dispatchId).toBe('ctx_paired_ssh')

    // Negative control: same env ID (ssh:env-1 vs runtime:env-1) WITHOUT a verified paired-HUB binding refuses fact match.
    const unverifiedEntry: AgentStatusEntry = {
      ...pairedEntry,
      connectionId: 'ssh:env-1',
      terminalHandle: toRemoteRuntimePtyId('pty-r', 'env-1')
    }
    const unverifiedFacts = selectTowerEntryFacts(
      [
        {
          hostId: 'runtime:env-1',
          paneKey,
          tabId: 'tab-ssh',
          worktreeId: wtId,
          verifiedHost: true
        }
      ],
      new Map([[paneKey, unverifiedEntry]]),
      undefined,
      {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
        repos: [
          {
            id: 'repo-hub',
            displayName: 'Runtime Repo',
            path: '/srv/worker',
            executionHostId: 'runtime:env-1'
          }
        ] as never,
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test fixture slice.
        worktreesByRepo: {
          'repo-hub': [
            { ...pairedWorktree, hostId: 'runtime:env-1', runtimeOwnerEnvironmentId: 'env-1' }
          ]
        } as never
      }
    )
    expect(unverifiedFacts.size).toBe(0)
  })
})
