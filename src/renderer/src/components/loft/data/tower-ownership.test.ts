import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { botRefKey } from '@/lib/bot-hosts'
import { sessionCandidates } from './tower-candidates'
import { assignTowerSessions, type TowerOwnershipInputs } from './tower-ownership'
import type { TowerSessionRow } from './tower-sessions'

function bot(id: string): Bot {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: ownership reads only these fields.
  return { id, name: id, hostId: 'local', folderWorkspaceId: `home-${id}` } as Bot
}

const ADA = bot('ada')
const BEN = bot('ben')

let n = 0
const state = ['ada', 'ben'].reduce(
  (s, botId, i) =>
    applyTowerIntent(
      s,
      { type: 'add-bot', requestId: `r-${botId}`, hostId: 'local', botId, name: botId },
      { now: i, newId: () => `m-${botId}-${++n}` }
    ).state,
  emptyTowerState()
)

function row(
  id: string,
  worktreeId: string,
  extra: Partial<TowerSessionRow> = {}
): TowerSessionRow {
  return {
    view: {
      id,
      title: id,
      kind: 'chat',
      origin: 'home',
      homeChat: false,
      status: 'idle',
      workspace: 'w',
      model: null,
      pendingQuestion: null,
      updatedAt: null,
      active: false
    },
    sessionKey: `key-${id}`,
    hostId: 'local',
    worktreeId,
    agent: 'claude',
    task: null,
    endedTurn: null,
    finishedAt: null,
    paneKey: `pane-${id}`,
    entityId: id,
    parentPaneKey: null,
    hasCard: false,
    ...extra
  }
}

const GROUP_WT = folderWorkspaceKey('ws-room')
const inputs = (rows: TowerSessionRow[]): TowerOwnershipInputs => ({
  members: state.members,
  botsByRef: new Map([ADA, BEN].map((b) => [botRefKey(b), b])),
  groups: [
    {
      hostId: 'local',
      folderWorkspaceId: 'ws-room',
      members: [
        { botId: 'ada', sessionId: 'room-ada' },
        { botId: 'ben', sessionId: 'room-ben' }
      ],
      threads: [{ id: 't', createdAt: 1, members: [{ botId: 'ada', sessionId: 'thread-ada' }] }]
    }
  ],
  rows
})

const idsOf = (owned: Map<string, TowerSessionRow[]>, botId: string): [string, string][] => {
  const member = state.members.find((m) => m.source.kind === 'bot' && m.source.botId === botId)!
  return (owned.get(member.memberId) ?? []).map((r) => [r.view.id, r.view.origin])
}

describe('assignTowerSessions', () => {
  it('gives each bot its home tabs, its group seats (in bot-home or group-home) and its thread seat, with origins', () => {
    const adaHome = folderWorkspaceKey('home-ada')
    const benHome = folderWorkspaceKey('home-ben')
    const owned = assignTowerSessions(
      inputs([
        row('home-1', adaHome),
        row('room-ada', adaHome),
        row('room-ben', benHome),
        row('thread-ada', GROUP_WT),
        row('room-ada', folderWorkspaceKey('elsewhere'), {
          view: { ...row('x', 'y').view, id: 'impostor' }
        })
      ])
    )
    expect(idsOf(owned, 'ada').sort()).toEqual([
      ['home-1', 'home'],
      ['room-ada', 'group'],
      ['thread-ada', 'group']
    ])
    expect(idsOf(owned, 'ben')).toEqual([['room-ben', 'group']])
  })

  it('attributes multi-hop worker chains to the parent bot, guards cycles, and keeps workers out of sessionCandidates', () => {
    const rows = [
      row('room-ada', folderWorkspaceKey('home-ada'), { paneKey: 'pane-room-ada' }),
      row('w1', 'git-1', { parentPaneKey: 'pane-room-ada', paneKey: 'pane-w1' }),
      row('w2', 'git-2', { parentPaneKey: 'pane-w1', paneKey: 'pane-w2' }),
      row('w3', 'git-3', { parentPaneKey: 'pane-unknown', paneKey: 'pane-w3' }),
      row('cycle-a', 'git-4', { parentPaneKey: 'pane-cycle-b', paneKey: 'pane-cycle-a' }),
      row('cycle-b', 'git-5', { parentPaneKey: 'pane-cycle-a', paneKey: 'pane-cycle-b' }),
      row('self-cycle', 'git-6', { parentPaneKey: 'pane-self', paneKey: 'pane-self' })
    ]
    const owned = assignTowerSessions(inputs(rows))
    expect(idsOf(owned, 'ada').sort()).toEqual([
      ['room-ada', 'group'],
      ['w1', 'worker'],
      ['w2', 'worker']
    ])
    expect(idsOf(owned, 'ben')).toEqual([])

    const ownedIds = new Set([...owned.values()].flatMap((list) => list.map((r) => r.view.id)))
    const candidates = sessionCandidates({
      state,
      bots: [ADA, BEN],
      sessionRows: rows,
      groups: inputs(rows).groups,
      ownedIds,
      agentLabel: (a) => a,
      formatEmployeeNo: (n) => `AL-${n}`
    })
    expect(candidates.map((c) => c.sessionKey)).not.toContain('key-w1')
    expect(candidates.map((c) => c.sessionKey)).not.toContain('key-w2')
  })

  it('keeps workers attributed to their parent bot after a tabless group/thread/home session drops from cards', () => {
    const adaWithHome = { ...ADA, chatSessionId: 'home-chat-ada' }
    const rows = [
      row('w-group', 'git-1', {
        parentPaneKey: chatPaneKey('room-ada'),
        paneKey: 'pane-w-group',
        view: { ...row('w-group', 'git-1').view, status: 'running' }
      }),
      row('w-thread', 'git-2', {
        parentPaneKey: chatPaneKey('thread-ada'),
        paneKey: 'pane-w-thread',
        view: { ...row('w-thread', 'git-2').view, status: 'running' }
      }),
      row('w-nested', 'git-3', {
        parentPaneKey: 'pane-w-group',
        paneKey: 'pane-w-nested',
        view: { ...row('w-nested', 'git-3').view, status: 'running' }
      }),
      row('w-home', 'git-4', {
        parentPaneKey: chatPaneKey('home-chat-ada'),
        paneKey: 'pane-w-home',
        view: { ...row('w-home', 'git-4').view, status: 'running' }
      })
    ]
    const owned = assignTowerSessions({
      ...inputs(rows),
      botsByRef: new Map([adaWithHome, BEN].map((b) => [botRefKey(b), b]))
    })
    expect(idsOf(owned, 'ada').sort()).toEqual([
      ['w-group', 'worker'],
      ['w-home', 'worker'],
      ['w-nested', 'worker'],
      ['w-thread', 'worker']
    ])
    expect(idsOf(owned, 'ben')).toEqual([])
  })

  it('isolates seeded group panes and multi-hop parent chains by hostId so a remote seed never claims a local worker', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: ownership reads only host, id and folderWorkspaceId.
    const remoteBen = { ...BEN, hostId: 'runtime:r' } as unknown as Bot
    const members = [
      applyTowerIntent(
        emptyTowerState(),
        {
          type: 'add-bot',
          requestId: 'x-remote-ben',
          hostId: 'runtime:r',
          botId: 'ben',
          name: 'ben'
        },
        { now: 1, newId: () => 'mm-remote-ben' }
      ).state.members[0]
    ]
    const localWorker = row('w-local', 'git-1', {
      hostId: 'local',
      paneKey: 'pane-w-local',
      parentPaneKey: chatPaneKey('bot-group-member-X')
    })
    const remoteChildOfLocal = row('w-remote-cross', 'git-2', {
      hostId: 'runtime:r',
      paneKey: 'pane-w-remote-cross',
      parentPaneKey: 'pane-w-local'
    })
    const groups = [
      {
        hostId: 'runtime:r' as const,
        folderWorkspaceId: 'ws-room-r',
        members: [{ botId: 'ben', sessionId: 'bot-group-member-X' }],
        threads: []
      }
    ]
    const rows = [localWorker, remoteChildOfLocal]
    const owned = assignTowerSessions({
      members,
      botsByRef: new Map([[botRefKey(remoteBen), remoteBen]]),
      groups,
      rows
    })
    expect(owned.get('mm-remote-ben')).toEqual([])

    const ownedIds = new Set([...owned.values()].flatMap((list) => list.map((r) => r.view.id)))
    const candidates = sessionCandidates({
      state: { ...emptyTowerState(), members },
      bots: [remoteBen],
      sessionRows: rows,
      groups,
      ownedIds,
      agentLabel: (a) => a,
      formatEmployeeNo: (n) => `AL-${n}`
    })
    expect(candidates.map((c) => [c.hostId, c.sessionKey])).toContainEqual(['local', 'key-w-local'])
  })

  it('never reclaims a stale or unrelated bot-group-member-* session under Home fallback', () => {
    const adaHome = folderWorkspaceKey('home-ada')
    const staleSeat = row('bot-group-member-retired', adaHome, {
      entityId: 'bot-group-member-retired',
      paneKey: chatPaneKey('bot-group-member-retired')
    })
    const owned = assignTowerSessions(inputs([row('home-1', adaHome), staleSeat]))
    expect(idsOf(owned, 'ada')).toEqual([['home-1', 'home']])
    const ownedIds = new Set([...owned.values()].flatMap((list) => list.map((r) => r.view.id)))
    const candidates = sessionCandidates({
      state,
      bots: [ADA, BEN],
      sessionRows: [staleSeat],
      groups: inputs([]).groups,
      ownedIds,
      agentLabel: (a) => a,
      formatEmployeeNo: (n) => `AL-${n}`
    })
    expect(candidates).toEqual([])
  })

  it.each([
    ['a then b', ['ada', 'ben']],
    ['b then a', ['ben', 'ada']]
  ])('gives a worker to nobody when its parent pane key is on two hosts (%s)', (_name, order) => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: ownership reads only the host and workspace.
    const remoteBen = { ...BEN, hostId: 'runtime:r' } as unknown as Bot
    const members = order.map(
      (botId, i) =>
        applyTowerIntent(
          emptyTowerState(),
          {
            type: 'add-bot',
            requestId: `x-${botId}`,
            hostId: botId === 'ben' ? 'runtime:r' : 'local',
            botId,
            name: botId
          },
          { now: i, newId: () => `mm-${botId}` }
        ).state.members[0]
    )
    const owned = assignTowerSessions({
      members,
      botsByRef: new Map(
        [botRefKey(ADA), botRefKey(remoteBen)].map((k, i) => [k, [ADA, remoteBen][i]])
      ),
      groups: [],
      rows: [
        row('parent-a', folderWorkspaceKey('home-ada'), { paneKey: 'chat:parent' }),
        row('parent-b', folderWorkspaceKey('home-ben'), {
          paneKey: 'chat:parent',
          hostId: 'runtime:r'
        }),
        row('child', 'git-1', { parentPaneKey: 'chat:parent', hostId: 'runtime:r' })
      ]
    })
    expect(
      [...owned.entries()].map(([memberId, rows]) => [memberId, rows.map((r) => r.view.id)])
    ).toEqual(order.map((botId) => [`mm-${botId}`, [botId === 'ben' ? 'parent-b' : 'parent-a']]))
  })

  it('keeps a worker with its parent chat that has no card', () => {
    const owned = assignTowerSessions(
      inputs([
        row('parent', folderWorkspaceKey('home-ada'), { paneKey: 'chat:parent' }),
        row('child', 'git-1', { parentPaneKey: 'chat:parent' })
      ])
    )
    expect(idsOf(owned, 'ada').sort()).toEqual([
      ['child', 'worker'],
      ['parent', 'home']
    ])
  })

  it('marks only the chat the bot record names as its Home, never a chat by its title', () => {
    const withSession = applyTowerIntent(
      state,
      {
        type: 'add-session',
        requestId: 'r-session',
        source: {
          kind: 'session',
          hostId: 'local',
          worktreeId: 'git-9',
          agent: 'claude',
          sessionKeys: ['key-bound']
        },
        profile: { name: 'Cy', avatar: null, avatarColor: null, avatarOutfit: null },
        role: null
      },
      { now: 9, newId: () => 'm-session' }
    ).state
    const named = (id: string, title: string, kind: 'chat' | 'terminal' = 'chat') => ({
      view: { ...row(id, 'w').view, title, kind }
    })
    const adaHome = folderWorkspaceKey('home-ada')
    const owned = assignTowerSessions({
      ...inputs([
        row('main', adaHome, named('main', 'Renamed by the owner')),
        row('side', adaHome),
        row('named-home', adaHome, named('named-home', 'Home')),
        row('shell', adaHome, { ...named('shell', 'Home', 'terminal'), entityId: 'main' }),
        row('room-ada', GROUP_WT, named('room-ada', 'Home')),
        row('worker', 'git-1', { ...named('worker', 'Home'), parentPaneKey: 'pane-main' }),
        row('bound', 'git-9', named('bound', 'Home'))
      ]),
      members: withSession.members,
      botsByRef: new Map([[botRefKey(ADA), { ...ADA, chatSessionId: 'main' }]])
    })
    const flags = [...owned.values()]
      .flat()
      .map((r): [string, string, boolean] => [r.view.id, r.view.origin, r.view.homeChat])
      .sort()
    expect(flags).toEqual([
      ['bound', 'home', false],
      ['main', 'home', true],
      ['named-home', 'home', false],
      ['room-ada', 'group', false],
      ['shell', 'home', false],
      ['side', 'home', false],
      ['worker', 'worker', false]
    ])
  })
})
