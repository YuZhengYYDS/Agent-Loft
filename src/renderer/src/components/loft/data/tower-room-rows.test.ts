import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { BotGroup } from '../../../../../shared/bots/bot-group-record-schema'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { botRefKey } from '@/lib/bot-hosts'
import { assignTowerSessions } from './tower-ownership'
import { buildTowerRoomRows, towerRoomSessionId, towerRoomSessions } from './tower-room-rows'

const ROOM_WT = folderWorkspaceKey('ws-room')

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: ownership reads only these fields.
const ada = { id: 'a', name: 'Ada', hostId: 'local', folderWorkspaceId: 'home-a' } as Bot

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the room rows read only these fields.
const group = {
  id: 'g',
  name: 'Design room',
  hostId: 'local',
  folderWorkspaceId: 'ws-room',
  members: [{ botId: 'a', sessionId: 'bot-group-member-a' }],
  threads: [{ id: 't', createdAt: 1, members: [{ botId: 'a', sessionId: 'bot-group-member-a-t' }] }]
} as BotGroup

function blockedCard(sessionId: string): DashboardCard {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the rows read only these fields.
  return {
    paneKey: chatPaneKey(sessionId),
    agentType: 'claude',
    bucket: 'attention',
    dotState: 'blocked',
    unseen: false,
    askSummary: 'Allow the edit?',
    worktreeId: ROOM_WT,
    tabId: 'room-tab',
    executionHostId: 'local',
    statusUpdatedAt: 5
  } as DashboardCard
}

const members = applyTowerIntent(
  emptyTowerState(),
  { type: 'add-bot', requestId: 'r', hostId: 'local', botId: 'a', name: 'Ada' },
  { now: 1, newId: () => 'mm-a' }
).state.members

describe('room member sessions', () => {
  it('give the member a row, with its question, for the main room and for a thread, with no tab open', () => {
    const cards = [blockedCard('bot-group-member-a'), blockedCard('bot-group-member-a-t')]
    const entries = towerRoomSessions([group], cards)
    const rows = buildTowerRoomRows(entries, new Map(), [])
    expect(rows.map((r) => [r.entityId, r.view.status, r.view.pendingQuestion])).toEqual([
      ['bot-group-member-a', 'needs-input', 'Allow the edit?'],
      ['bot-group-member-a-t', 'needs-input', 'Allow the edit?']
    ])
    const owned = assignTowerSessions({
      members,
      botsByRef: new Map([[botRefKey(ada), ada]]),
      groups: [group],
      rows
    })
    expect(owned.get('mm-a')?.map((r) => [r.entityId, r.view.origin])).toEqual([
      ['bot-group-member-a', 'group'],
      ['bot-group-member-a-t', 'group']
    ])
    expect(entries.map(towerRoomSessionId)).toEqual([
      JSON.stringify(['room', 'local', 'g', 'bot-group-member-a']),
      JSON.stringify(['room', 'local', 't', 'bot-group-member-a-t'])
    ])
  })

  it('does not count a session twice when it also has a tab of its own', () => {
    const entries = towerRoomSessions([group], [blockedCard('bot-group-member-a')])
    const [row] = buildTowerRoomRows(entries, new Map(), [])
    expect(buildTowerRoomRows(entries, new Map(), [row])).toEqual([])
  })

  it('ignores a card from another workspace or host', () => {
    const elsewhere = { ...blockedCard('bot-group-member-a'), worktreeId: 'other' }
    const remote = { ...blockedCard('bot-group-member-a'), executionHostId: 'runtime:r' as const }
    expect(towerRoomSessions([group], [elsewhere, remote])).toEqual([])
  })
})
