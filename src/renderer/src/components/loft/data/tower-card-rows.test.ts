import { describe, expect, it, vi } from 'vitest'
import { botRefKey } from '@/lib/bot-hosts'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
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

  it('routes tabless card clicks to bot Home or reveals/activates the worker workspace cleanly', () => {
    const bgBotCard = card({
      paneKey: chatPaneKey('bg-auto-run-1'),
      worktreeId: ADA_HOME
    })
    const workerCard = card({
      paneKey: chatPaneKey('worker-closed-tab'),
      worktreeId: 'repo-1::/wt-worker',
      parentPaneKey: chatPaneKey('bot-group-member-ada')
    })
    const [bgEntry, workerEntry] = towerTablessCardSessions([bgBotCard, workerCard], [], [], [ada])

    const openBotHome = vi.fn(() => true)
    const revealCard = vi.fn(() => false)
    const activateWorkspace = vi.fn(() => true)

    expect(
      openTowerCardSession(bgEntry, [ada], { openBotHome, revealCard, activateWorkspace })
    ).toBe(true)
    expect(openBotHome).toHaveBeenCalledWith(ada)

    expect(
      openTowerCardSession(workerEntry, [ada], { openBotHome, revealCard, activateWorkspace })
    ).toBe(true)
    expect(revealCard).toHaveBeenCalledWith(workerCard)
    expect(activateWorkspace).toHaveBeenCalledWith('repo-1::/wt-worker', 'local')
  })
})
