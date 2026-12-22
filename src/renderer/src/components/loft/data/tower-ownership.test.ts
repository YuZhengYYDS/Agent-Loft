import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { botRefKey } from '@/lib/bot-hosts'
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
    paneKey: `pane-${id}`,
    entityId: id,
    parentPaneKey: null,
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
  it('gives each bot its home tabs, its group seats and its thread seat, with origins', () => {
    const owned = assignTowerSessions(
      inputs([
        row('home-1', folderWorkspaceKey('home-ada')),
        row('room-ada', GROUP_WT),
        row('room-ben', GROUP_WT),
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

  it('credits a worker to the member whose session started it, one level only', () => {
    const owned = assignTowerSessions(
      inputs([
        row('room-ada', GROUP_WT, { paneKey: 'pane-room-ada' }),
        row('w1', 'git-1', { parentPaneKey: 'pane-room-ada', paneKey: 'pane-w1' }),
        row('w2', 'git-2', { parentPaneKey: 'pane-w1', paneKey: 'pane-w2' }),
        row('w3', 'git-3', { parentPaneKey: 'pane-unknown' })
      ])
    )
    expect(idsOf(owned, 'ada').sort()).toEqual([
      ['room-ada', 'group'],
      ['w1', 'worker']
    ])
    expect(idsOf(owned, 'ben')).toEqual([])
  })
})
