import { describe, expect, it } from 'vitest'
import { mascotAvatar } from '../bot-avatar'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId,
  type ExecutionHostId
} from '../execution-host/execution-host'
import {
  TOWER_SCHEMA_VERSION,
  type TowerMemberRecord,
  type TowerState
} from '../tower/tower-state-contract'
import type { BotGroup } from './bot-group-schema'
import {
  buildOfficeRosterSummary,
  OFFICE_CHAT_LOCAL_MEMBER_LIMIT,
  type OfficeRosterBot
} from './office-roster'

function makeBot(
  id: string,
  name: string,
  hostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID
): OfficeRosterBot {
  return {
    id,
    name,
    hostId,
    folder: id,
    folderWorkspaceId: `fw-${id}`,
    agent: 'claude',
    avatar: mascotAvatar('A1'),
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: `chat-${id}`,
    createdAt: 1,
    updatedAt: 1
  }
}

function makeBotMember(
  memberId: string,
  employeeNo: number,
  botId: string,
  name: string,
  hostId: string = LOCAL_EXECUTION_HOST_ID,
  presence: TowerMemberRecord['presence'] = 'active'
): TowerMemberRecord {
  return {
    memberId,
    employeeNo,
    source: { kind: 'bot', hostId, botId },
    presence,
    seat: { floor: 1, seat: 0 },
    lastSeat: null,
    joinedAt: employeeNo,
    lastKnownName: name,
    roleOverride: null,
    profile: null
  }
}

function makeSessionMember(memberId: string, employeeNo: number, name: string): TowerMemberRecord {
  return {
    memberId,
    employeeNo,
    source: {
      kind: 'session',
      hostId: LOCAL_EXECUTION_HOST_ID,
      worktreeId: 'wt-1',
      agent: 'codex',
      sessionKeys: ['sess-1']
    },
    presence: 'active',
    seat: { floor: 1, seat: 1 },
    lastSeat: null,
    joinedAt: employeeNo,
    lastKnownName: name,
    roleOverride: null,
    profile: { name, avatar: null, avatarColor: null, avatarOutfit: null }
  }
}

function makeTowerState(
  members: readonly TowerMemberRecord[],
  commanderMemberId: string | null
): TowerState {
  return {
    schemaVersion: TOWER_SCHEMA_VERSION,
    revision: 1,
    nextEmployeeNo: members.length + 1,
    commanderMemberId,
    commanderSince: commanderMemberId ? 10 : null,
    commanderChosenByOwner: false,
    members,
    acceptedRequests: [],
    listingReadAt: {}
  }
}

describe('buildOfficeRosterSummary', () => {
  it('places the active tower commander first and classifies session, remote, and over-limit people as not in chat', () => {
    const localBots = Array.from({ length: OFFICE_CHAT_LOCAL_MEMBER_LIMIT + 2 }, (_, idx) =>
      makeBot(`bot-${idx + 1}`, `Bot ${idx + 1}`)
    )
    const remoteHostId = toRuntimeExecutionHostId('env-remote-mac')
    const remoteBot = makeBot('remote-1', 'Remote Nova', remoteHostId)

    const group: Pick<BotGroup, 'hostId' | 'members' | 'remoteMembers' | 'replyMode'> = {
      hostId: LOCAL_EXECUTION_HOST_ID,
      members: localBots
        .slice(0, OFFICE_CHAT_LOCAL_MEMBER_LIMIT)
        .map((bot) => ({ botId: bot.id, sessionId: `sess-${bot.id}` })),
      replyMode: { kind: 'bot', botId: 'bot-1' }
    }

    const towerMembers: TowerMemberRecord[] = [
      ...localBots.map((bot, idx) =>
        makeBotMember(`m-local-${idx + 1}`, idx + 1, bot.id, bot.name)
      ),
      makeSessionMember('m-session-1', 100, 'Terminal Alex'),
      makeBotMember('m-remote-1', 101, remoteBot.id, 'Old Remote Name', remoteHostId),
      makeBotMember(
        'm-removed',
        102,
        'gone-bot',
        'Removed Person',
        LOCAL_EXECUTION_HOST_ID,
        'removed'
      )
    ]
    // Commander comes from group.replyMode so strip order, star, and reply line never split from group membership.
    const summary = buildOfficeRosterSummary(
      group,
      [...localBots, remoteBot],
      makeTowerState(towerMembers, 'm-local-5')
    )

    expect(summary.commanderBotId).toBe('bot-1')
    expect(summary.commanderMemberId).toBe('m-local-1')
    expect(summary.inChat).toHaveLength(OFFICE_CHAT_LOCAL_MEMBER_LIMIT)
    expect(summary.inChat[0]?.bot.id).toBe('bot-1')
    expect(summary.inChat[0]?.isCommander).toBe(true)
    expect(summary.inChat[0]?.towerMemberId).toBe('m-local-1')
    expect(summary.inChat[1]?.isCommander).toBe(false)

    expect(summary.notInChat).toEqual([
      { memberId: 'm-local-33', employeeNo: 33, name: 'Bot 33', reason: 'over-limit' },
      { memberId: 'm-local-34', employeeNo: 34, name: 'Bot 34', reason: 'over-limit' },
      { memberId: 'm-session-1', employeeNo: 100, name: 'Terminal Alex', reason: 'not-a-bot' },
      { memberId: 'm-remote-1', employeeNo: 101, name: 'Remote Nova', reason: 'remote-host' }
    ])
    // 32 in chat + 4 not in chat = 36 active tower people (removed member excluded).
    expect(summary.peopleCount).toBe(36)
  })

  it('anchors commander to group.replyMode while tower is ahead and clears commander once group updates to mentions', () => {
    const bots = [makeBot('sage', 'Sage'), makeBot('fable', 'Fable 5.2')]
    const groupWithCommander: Pick<BotGroup, 'hostId' | 'members' | 'remoteMembers' | 'replyMode'> =
      {
        hostId: LOCAL_EXECUTION_HOST_ID,
        members: [
          { botId: 'sage', sessionId: 's1' },
          { botId: 'fable', sessionId: 's2' }
        ],
        replyMode: { kind: 'bot', botId: 'fable' }
      }
    const members = [
      makeBotMember('m-sage', 1, 'sage', 'Sage'),
      makeBotMember('m-fable', 2, 'fable', 'Fable 5.2'),
      makeSessionMember('m-session', 3, 'Session Lead')
    ]

    // Tower cleared commander before group synced: keeps Fable as commander alongside Fable's avatar.
    const towerAheadCleared = buildOfficeRosterSummary(
      groupWithCommander,
      bots,
      makeTowerState(members, null)
    )
    expect(towerAheadCleared.commanderBotId).toBe('fable')
    expect(towerAheadCleared.inChat[0]?.bot.id).toBe('fable')
    expect(towerAheadCleared.inChat[0]?.isCommander).toBe(true)
    expect(towerAheadCleared.peopleCount).toBe(3)

    // Once group updates to mentions, commander clears atomically.
    const syncedNoCommander = buildOfficeRosterSummary(
      { ...groupWithCommander, replyMode: { kind: 'mentions' } },
      bots,
      makeTowerState(members, null)
    )
    expect(syncedNoCommander.commanderBotId).toBeNull()
    expect(syncedNoCommander.inChat.map((entry) => entry.isCommander)).toEqual([false, false])
    expect(syncedNoCommander.peopleCount).toBe(3)

    const beforeTowerLoaded = buildOfficeRosterSummary(groupWithCommander, bots, null)
    expect(beforeTowerLoaded.commanderBotId).toBe('fable')
    expect(beforeTowerLoaded.inChat[0]?.bot.id).toBe('fable')
    expect(beforeTowerLoaded.peopleCount).toBe(2)
  })

  it('holds newly added local bots listed in heldNotSyncedMemberIds and excludes deleted bots from peopleCount', () => {
    const bots = [makeBot('fable', 'Fable 5.2'), makeBot('sage', 'Sage'), makeBot('quill', 'Quill')]
    const group: Pick<BotGroup, 'hostId' | 'members' | 'remoteMembers' | 'replyMode'> = {
      hostId: LOCAL_EXECUTION_HOST_ID,
      members: [
        { botId: 'fable', sessionId: 's1' },
        { botId: 'sage', sessionId: 's2' }
      ],
      replyMode: { kind: 'bot', botId: 'fable' }
    }
    const towerWithAddedQuill = makeTowerState(
      [
        makeBotMember('m-fable', 1, 'fable', 'Fable 5.2'),
        makeBotMember('m-sage', 2, 'sage', 'Sage'),
        makeBotMember('m-quill', 3, 'quill', 'Quill'),
        makeSessionMember('m-session', 4, 'Terminal Alex')
      ],
      'm-fable'
    )

    const held = buildOfficeRosterSummary(group, bots, towerWithAddedQuill, {
      heldNotSyncedMemberIds: new Set(['m-quill'])
    })
    expect(held.notInChat.map((p) => p.name)).toEqual(['Terminal Alex'])
    expect(held.peopleCount).toBe(3)

    // After hold expires, an unsynced live bot converges into notInChat with reason 'not-synced'.
    const released = buildOfficeRosterSummary(group, bots, towerWithAddedQuill)
    expect(released.notInChat).toEqual([
      { memberId: 'm-quill', employeeNo: 3, name: 'Quill', reason: 'not-synced' },
      { memberId: 'm-session', employeeNo: 4, name: 'Terminal Alex', reason: 'not-a-bot' }
    ])
    expect(released.peopleCount).toBe(4)

    // When bots.delete drops a bot from bots & group before tower retires it, never flash it as not-in-chat.
    const deletedBeforeTowerRetires = buildOfficeRosterSummary(
      group,
      bots.slice(0, 2),
      towerWithAddedQuill
    )
    expect(deletedBeforeTowerRetires.notInChat.map((p) => p.name)).toEqual(['Terminal Alex'])
    expect(deletedBeforeTowerRetires.peopleCount).toBe(3)

    // When bots catalog drops a deleted bot before group updates, peopleCount matches rendered faces.
    const afterBotDeleted = buildOfficeRosterSummary(
      group,
      [bots[0]!],
      makeTowerState(
        [
          makeBotMember('m-fable', 1, 'fable', 'Fable 5.2'),
          makeSessionMember('m-session', 4, 'Terminal Alex')
        ],
        'm-fable'
      )
    )
    expect(afterBotDeleted.inChat.map((entry) => entry.bot.id)).toEqual(['fable'])
    expect(afterBotDeleted.peopleCount).toBe(2)
  })
})
