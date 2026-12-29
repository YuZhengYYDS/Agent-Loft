import { describe, expect, it } from 'vitest'
import type { Translate } from '@/i18n/use-translate'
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
const ADA_HOME_WT = folderWorkspaceKey('home-a')

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: ownership reads only these fields.
const ada = { id: 'a', name: 'Ada', hostId: 'local', folderWorkspaceId: 'home-a' } as Bot
const botsByRef = new Map([[botRefKey(ada), ada]])

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the room rows read only these fields.
const group = {
  id: 'g',
  name: 'Design room',
  hostId: 'local',
  folderWorkspaceId: 'ws-room',
  members: [{ botId: 'a', sessionId: 'bot-group-member-a' }],
  threads: [{ id: 't', createdAt: 1, members: [{ botId: 'a', sessionId: 'bot-group-member-a-t' }] }]
} as BotGroup

function blockedCard(sessionId: string, worktreeId: string = ADA_HOME_WT): DashboardCard {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the rows read only these fields.
  return {
    paneKey: chatPaneKey(sessionId),
    agentType: 'claude',
    bucket: 'attention',
    dotState: 'blocked',
    unseen: false,
    askSummary: 'Allow the edit?',
    worktreeId,
    tabId: 'room-tab',
    executionHostId: 'local',
    statusUpdatedAt: 5
  } as DashboardCard
}

function workingCard(sessionId: string, worktreeId = ADA_HOME_WT): DashboardCard {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the rows read only these fields.
  return {
    paneKey: chatPaneKey(sessionId),
    agentType: 'antigravity',
    bucket: 'working',
    dotState: 'working',
    unseen: false,
    task: 'Audit Pixel Office sync',
    worktreeId,
    tabId: 'room-tab',
    executionHostId: 'local',
    statusUpdatedAt: 10
  } as DashboardCard
}

const members = applyTowerIntent(
  emptyTowerState(),
  { type: 'add-bot', requestId: 'r', hostId: 'local', botId: 'a', name: 'Ada' },
  { now: 1, newId: () => 'mm-a' }
).state.members

describe('room member sessions', () => {
  it('matches real bot-home worktreeId cards for the main room and thread, with active working status and origin group', () => {
    const cards = [
      workingCard('bot-group-member-a', ADA_HOME_WT),
      blockedCard('bot-group-member-a-t', ADA_HOME_WT)
    ]
    const entries = towerRoomSessions([group], cards, botsByRef)
    const rows = buildTowerRoomRows(entries, new Map(), [])
    expect(
      rows.map((r) => [r.entityId, r.view.status, r.view.origin, r.view.pendingQuestion])
    ).toEqual([
      ['bot-group-member-a-t', 'needs-input', 'group', 'Allow the edit?'],
      ['bot-group-member-a', 'running', 'group', null]
    ])
    const owned = assignTowerSessions({
      members,
      botsByRef,
      groups: [group],
      rows
    })
    expect(owned.get('mm-a')?.map((r) => [r.entityId, r.view.origin, r.view.status])).toEqual([
      ['bot-group-member-a-t', 'group', 'needs-input'],
      ['bot-group-member-a', 'group', 'running']
    ])
    expect(entries.map(towerRoomSessionId)).toEqual([
      JSON.stringify(['room', 'local', 'g', 'bot-group-member-a']),
      JSON.stringify(['room', 'local', 't', 'bot-group-member-a-t'])
    ])
  })

  it('also accepts group-home worktreeId cards for backwards compatibility', () => {
    const cards = [blockedCard('bot-group-member-a', ROOM_WT)]
    const entries = towerRoomSessions([group], cards, botsByRef)
    expect(entries).toHaveLength(1)
    expect(entries[0]?.sessionId).toBe('bot-group-member-a')
  })

  it('does not count a session twice when it also has a tab of its own', () => {
    const entries = towerRoomSessions(
      [group],
      [blockedCard('bot-group-member-a', ADA_HOME_WT)],
      botsByRef
    )
    const [row] = buildTowerRoomRows(entries, new Map(), [])
    expect(buildTowerRoomRows(entries, new Map(), [row])).toEqual([])
  })

  it('ignores a card from another workspace or host', () => {
    const elsewhere = { ...blockedCard('bot-group-member-a', 'other') }
    const remote = {
      ...blockedCard('bot-group-member-a', ADA_HOME_WT),
      executionHostId: 'runtime:r' as const
    }
    expect(towerRoomSessions([group], [elsewhere, remote], botsByRef)).toEqual([])
  })

  it('uses localized Office name for managed Office group and keeps ordinary groups unchanged', () => {
    const managedOffice: BotGroup = {
      ...group,
      id: 'g-office',
      name: 'Office HQ',
      managedBy: 'office'
    }
    const ordinaryOffice: BotGroup = {
      ...group,
      id: 'g-plain',
      name: 'Office',
      folderWorkspaceId: 'ws-plain',
      members: [{ botId: 'a', sessionId: 'bot-group-member-plain' }],
      threads: [],
      managedBy: undefined
    }
    const zhT: Translate = (key, fallback) =>
      key === 'office.section.title' ? '办公室' : (fallback ?? key)
    const managedEntries = towerRoomSessions(
      [managedOffice],
      [blockedCard('bot-group-member-a', ADA_HOME_WT)],
      botsByRef
    )
    const managedRows = buildTowerRoomRows(managedEntries, new Map(), [], undefined, zhT)
    expect(managedRows[0]?.view.title).toBe('办公室')
    expect(managedRows[0]?.view.workspace).toBe('办公室')

    const plainCard = blockedCard('bot-group-member-plain', ADA_HOME_WT)
    const plainEntries = towerRoomSessions([ordinaryOffice], [plainCard], botsByRef)
    const plainRows = buildTowerRoomRows(plainEntries, new Map(), [], undefined, zhT)
    expect(plainRows[0]?.view.title).toBe('Office')
    expect(plainRows[0]?.view.workspace).toBe('Office')
  })
})
