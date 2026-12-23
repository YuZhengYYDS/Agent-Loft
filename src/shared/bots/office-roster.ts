import type { Bot } from '../bot-types'
import { toRuntimeExecutionHostId, type ExecutionHostId } from '../execution-host/execution-host'
import type { TowerMemberRecord, TowerState } from '../tower/tower-state-contract'
import type { BotGroup } from './bot-group-schema'
import { orderOfficeMembers } from './office-group'

/** Matches the local bot cap enforced by `BotGroupCreate` / `BotGroupUpdate`. */
export const OFFICE_CHAT_LOCAL_MEMBER_LIMIT = 32

export type OfficeNotInChatReason = 'not-a-bot' | 'remote-host' | 'over-limit' | 'not-synced'

export type OfficeRosterBot = Omit<Bot, 'hostId'> & { readonly hostId: ExecutionHostId }

export type OfficeChatMemberEntry<B extends OfficeRosterBot = Bot> = {
  readonly bot: B
  readonly towerMemberId: string | null
  readonly isCommander: boolean
}

export type OfficeNotInChatPerson = {
  readonly memberId: string
  readonly employeeNo: number
  readonly name: string
  readonly reason: OfficeNotInChatReason
}

export type OfficeRosterSummary<B extends OfficeRosterBot = Bot> = {
  readonly commanderBotId: string | null
  readonly commanderMemberId: string | null
  readonly inChat: readonly OfficeChatMemberEntry<B>[]
  readonly notInChat: readonly OfficeNotInChatPerson[]
  /** Consistent across the Office sidebar row and Office chat header: in-chat members + office-only people. */
  readonly peopleCount: number
}

function resolveMemberName(
  member: TowerMemberRecord,
  botsByHostAndId: ReadonlyMap<string, OfficeRosterBot>
): string {
  if (member.source.kind === 'session') {
    return member.profile?.name || member.lastKnownName
  }
  return (
    botsByHostAndId.get(`${member.source.hostId}\0${member.source.botId}`)?.name ??
    member.lastKnownName
  )
}

/**
 * Computes the Office chat roster, commander, not-in-chat people, and shared people count
 * from the managed group, live bots, and TowerState.
 */
export function buildOfficeRosterSummary<B extends OfficeRosterBot>(
  group: Pick<BotGroup, 'hostId' | 'members' | 'remoteMembers' | 'replyMode'>,
  bots: readonly B[],
  towerState: TowerState | null
): OfficeRosterSummary<B> {
  const botsByHostAndId = new Map<string, B>()
  for (const bot of bots) {
    botsByHostAndId.set(`${bot.hostId}\0${bot.id}`, bot)
  }

  const groupLocalBotIds = new Set(group.members.map((member) => member.botId))
  const groupRemoteKeys = new Set(
    (group.remoteMembers ?? []).map(
      (remote) => `${toRuntimeExecutionHostId(remote.environmentId)}\0${remote.botId}`
    )
  )

  const activeTowerMembers = towerState
    ? towerState.members
        .filter((member) => member.presence === 'active')
        .sort((a, b) => a.employeeNo - b.employeeNo)
    : []

  const towerLocalBotById = new Map<string, TowerMemberRecord>()
  let activeLocalBotCount = 0
  for (const member of activeTowerMembers) {
    if (member.source.kind === 'bot' && member.source.hostId === group.hostId) {
      activeLocalBotCount += 1
      towerLocalBotById.set(member.source.botId, member)
    }
  }

  let commanderBotId: string | null = null
  let commanderMemberId: string | null = null
  if (towerState) {
    const activeCommander = towerState.commanderMemberId
      ? activeTowerMembers.find((member) => member.memberId === towerState.commanderMemberId)
      : undefined
    if (
      activeCommander?.source.kind === 'bot' &&
      activeCommander.source.hostId === group.hostId &&
      groupLocalBotIds.has(activeCommander.source.botId)
    ) {
      commanderBotId = activeCommander.source.botId
      commanderMemberId = activeCommander.memberId
    }
  } else if (group.replyMode.kind === 'bot' && groupLocalBotIds.has(group.replyMode.botId)) {
    commanderBotId = group.replyMode.botId
  }

  const localChatBots = group.members.flatMap((member) => {
    const bot = botsByHostAndId.get(`${group.hostId}\0${member.botId}`)
    return bot ? [bot] : []
  })
  const orderedChatBots = orderOfficeMembers(localChatBots, commanderBotId)
  const inChat: OfficeChatMemberEntry<B>[] = orderedChatBots.map((bot) => ({
    bot,
    towerMemberId: towerLocalBotById.get(bot.id)?.memberId ?? null,
    isCommander: commanderBotId !== null && bot.id === commanderBotId
  }))

  const overChatCap =
    activeLocalBotCount > OFFICE_CHAT_LOCAL_MEMBER_LIMIT ||
    group.members.length >= OFFICE_CHAT_LOCAL_MEMBER_LIMIT
  const notInChat: OfficeNotInChatPerson[] = []
  for (const member of activeTowerMembers) {
    if (member.source.kind === 'session') {
      notInChat.push({
        memberId: member.memberId,
        employeeNo: member.employeeNo,
        name: resolveMemberName(member, botsByHostAndId),
        reason: 'not-a-bot'
      })
      continue
    }
    if (member.source.hostId !== group.hostId) {
      const remoteKey = `${member.source.hostId}\0${member.source.botId}`
      if (!groupRemoteKeys.has(remoteKey)) {
        notInChat.push({
          memberId: member.memberId,
          employeeNo: member.employeeNo,
          name: resolveMemberName(member, botsByHostAndId),
          reason: 'remote-host'
        })
      }
      continue
    }
    if (!groupLocalBotIds.has(member.source.botId)) {
      notInChat.push({
        memberId: member.memberId,
        employeeNo: member.employeeNo,
        name: resolveMemberName(member, botsByHostAndId),
        reason: overChatCap ? 'over-limit' : 'not-synced'
      })
    }
  }

  const inChatCount = Math.max(inChat.length, group.members.length)
  return {
    commanderBotId,
    commanderMemberId,
    inChat,
    notInChat,
    peopleCount: inChatCount + notInChat.length
  }
}
