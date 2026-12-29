import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { projectOfficeSessions } from '../office-state-model'
import { towerEntryFactKey } from './tower-entry-facts'
import { botSessionRows, buildTowerSessionRows } from './tower-sessions'
import { towerNativeQuestion, towerNativeQuestionKey } from './tower-native-questions'

const HOME = folderWorkspaceKey('home-ada')

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these fields.
const ada = { id: 'a1', name: 'Ada', hostId: 'local', folderWorkspaceId: 'home-ada' } as Bot

function chatTab(id: string, executionHostId: string | undefined): Tab {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these fields.
  return {
    id,
    entityId: `chat-${id}`,
    contentType: 'agent-session',
    worktreeId: HOME,
    label: `Chat ${id}`,
    createdAt: 1,
    agentSessionAgent: 'claude',
    executionHostId
  } as Tab
}

function card(over: Partial<DashboardCard>): DashboardCard {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these fields.
  return {
    paneKey: 'pane',
    agentType: 'claude',
    bucket: 'idle',
    dotState: 'idle',
    unseen: false,
    task: 'Write docs',
    worktreeId: HOME,
    tabId: 't1',
    executionHostId: 'local',
    statusUpdatedAt: 500,
    ...over
  } as DashboardCard
}

const workspace = (executionHostId: string) => ({
  repoId: 'r',
  worktreeId: HOME,
  repoName: 'repo',
  worktreeName: 'home',
  executionHostId
})

function project(tabs: Tab[], cards: DashboardCard[], hosts: string[]) {
  return projectOfficeSessions({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only cards and workspaces.
    snapshot: { cards, workspaces: hosts.map(workspace) } as never,
    bots: [ada],
    tabs,
    launches: [],
    front: null
  })
}

describe('tower session rows', () => {
  it('keeps the id the office jumps with, and maps status, question and model', () => {
    const { rows, targets } = project(
      [chatTab('t1', 'local')],
      [
        card({
          paneKey: chatPaneKey('chat-t1'),
          bucket: 'attention',
          dotState: 'blocked',
          askSummary: 'Approve the edit?'
        })
      ],
      ['local']
    )
    const facts = new Map([
      [
        towerEntryFactKey('local', chatPaneKey('chat-t1')),
        {
          model: 'sonnet',
          pendingInputOrApproval: false,
          dispatchId: null,
          dispatchStatus: null,
          taskTitle: null
        }
      ]
    ])
    const [row] = buildTowerSessionRows(rows, facts)
    expect(targets.has(row.view.id)).toBe(true)
    expect(row.view).toMatchObject({
      kind: 'chat',
      status: 'needs-input',
      pendingQuestion: 'Approve the edit?',
      model: 'sonnet',
      updatedAt: 500
    })
    expect(row.sessionKey).toBe(chatPaneKey('chat-t1'))
    expect(row).toMatchObject({ hostId: 'local', worktreeId: HOME, task: 'Write docs' })
  })

  it('skips an unstamped tab that two hosts could own', () => {
    const { rows } = project([chatTab('t1', undefined)], [], ['local', 'runtime:x'])
    expect(rows).toEqual([])
  })

  it('groups a bot home by host and workspace only', () => {
    const { rows } = project([chatTab('t1', 'local')], [], ['local'])
    const built = buildTowerSessionRows(rows, new Map())
    expect(built.map((r) => [r.view.kind, r.view.status, r.view.updatedAt])).toEqual([
      ['chat', 'idle', null]
    ])
    expect(botSessionRows(built, { hostId: 'local', worktreeId: HOME })).toHaveLength(1)
    expect(botSessionRows(built, { hostId: 'runtime:x', worktreeId: HOME })).toHaveLength(0)
    expect(botSessionRows(built, { hostId: 'local', worktreeId: 'other' })).toHaveLength(0)
  })

  it('jumps to the exact tab of a group-room seat and of a worker, and skips an unstamped shared one', () => {
    const roomWt = folderWorkspaceKey('ws-room')
    const roomTab = { ...chatTab('r1', 'local'), worktreeId: roomWt, entityId: 'room-ada' }
    const unstamped = { ...chatTab('r2', undefined), worktreeId: roomWt, entityId: 'room-x' }
    const workerTab = { ...chatTab('w1', 'local'), worktreeId: 'git-1', entityId: 'worker-1' }
    const cards = [
      card({ paneKey: chatPaneKey('room-ada'), worktreeId: roomWt, tabId: 'r1' }),
      card({
        paneKey: chatPaneKey('worker-1'),
        worktreeId: 'git-1',
        tabId: 'w1',
        parentPaneKey: chatPaneKey('room-ada')
      })
    ]
    const both = (wt: string) => ({ ...workspace('local'), worktreeId: wt })
    const { rows, targets } = projectOfficeSessions({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only cards and workspaces.
      snapshot: {
        cards,
        workspaces: [both(roomWt), { ...both(roomWt), executionHostId: 'runtime:x' }, both('git-1')]
      } as never,
      bots: [ada],
      tabs: [roomTab, unstamped, workerTab],
      launches: [],
      front: null
    })
    const built = buildTowerSessionRows(rows, new Map())
    expect(built.map((r) => r.entityId).sort()).toEqual(['room-ada', 'worker-1'])
    for (const r of built) {
      expect(targets.get(r.view.id)).toMatchObject({
        worktreeId: r.worktreeId,
        executionHostId: 'local'
      })
    }
    expect(built.find((r) => r.entityId === 'worker-1')?.parentPaneKey).toBe(
      chatPaneKey('room-ada')
    )
  })

  it('shows a native chat question the status row has no text for, seen or not, and only while it waits', () => {
    const asking = {
      status: 'attention',
      awaitsBlockingQuestion: { text: 'Which one for QA?' }
    } as const
    const native = new Map<string, string>()
    const question = towerNativeQuestion(asking)
    if (question) {
      native.set(towerNativeQuestionKey('local', chatPaneKey('chat-t1')), question)
    }
    const waiting = {
      paneKey: chatPaneKey('chat-t1'),
      bucket: 'attention',
      dotState: 'waiting'
    } as const
    for (const unseen of [true, false]) {
      const { rows } = project([chatTab('t1', 'local')], [card({ ...waiting, unseen })], ['local'])
      const [row] = buildTowerSessionRows(rows, new Map(), native)
      expect(row.view).toMatchObject({
        status: 'needs-input',
        pendingQuestion: 'Which one for QA?'
      })
    }
    const answered = project(
      [chatTab('t1', 'local')],
      [card({ paneKey: chatPaneKey('chat-t1'), bucket: 'working', dotState: 'working' })],
      ['local']
    )
    expect(buildTowerSessionRows(answered.rows, new Map(), native)[0].view.pendingQuestion).toBe(
      null
    )
    expect(towerNativeQuestion({ status: 'attention' })).toBe(null)
    expect(
      towerNativeQuestion({ status: 'working', awaitsBlockingQuestion: { text: 'Which one?' } })
    ).toBe(null)
  })

  it('keeps a hook ask over the native question', () => {
    const { rows } = project(
      [chatTab('t1', 'local')],
      [card({ paneKey: chatPaneKey('chat-t1'), bucket: 'attention', askSummary: 'Approve?' })],
      ['local']
    )
    const native = new Map([
      [towerNativeQuestionKey('local', chatPaneKey('chat-t1')), 'Which one?']
    ])
    expect(buildTowerSessionRows(rows, new Map(), native)[0].view.pendingQuestion).toBe('Approve?')
  })

  it('keeps each host its own question when two hosts hold the same chat id', () => {
    // astra6.3's input: one session id on local and runtime:x; the app admits only the first card.
    const paneKey = chatPaneKey('chat-same')
    const local = { ...chatTab('l1', 'local'), entityId: 'chat-same' }
    const other = { ...chatTab('r1', 'runtime:x'), entityId: 'chat-same', worktreeId: 'folder:h-1' }
    const both = (wt: string, host: string) => ({ ...workspace(host), worktreeId: wt })
    const { rows } = projectOfficeSessions({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only cards and workspaces.
      snapshot: {
        cards: [card({ paneKey, tabId: 'l1', bucket: 'attention', dotState: 'waiting' })],
        workspaces: [both(HOME, 'local'), both('folder:h-1', 'runtime:x')]
      } as never,
      bots: [ada],
      tabs: [local, other],
      launches: [],
      front: null
    })
    const native = new Map([
      [towerNativeQuestionKey('local', paneKey), 'local?'],
      [towerNativeQuestionKey('runtime:x', paneKey), 'runtime:x?']
    ])
    const built = buildTowerSessionRows(rows, new Map(), native)
    expect(built.map((r) => [r.hostId, r.hasCard, r.view.pendingQuestion]).sort()).toEqual([
      ['local', true, 'local?'],
      ['runtime:x', false, null]
    ])
  })
})
