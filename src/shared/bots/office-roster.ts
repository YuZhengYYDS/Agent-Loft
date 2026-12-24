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

export type OfficeRosterOptions = {
  /** Active local tower memberIds newly added to the office and temporarily held while group sync catches up. */
  readonly heldNotSyncedMemberIds?: ReadonlySet<string>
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
 * from one consistent group-anchored snapshot plus office-only people from TowerState.
 */
export function buildOfficeRosterSummary<B extends OfficeRosterBot>(
  group: Pick<BotGroup, 'hostId' | 'members' | 'remoteMembers' | 'replyMode'>,
  bots: readonly B[],
  towerState: TowerState | null,
  options?: OfficeRosterOptions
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

  const localChatBots = group.members.flatMap((member) => {
    const bot = botsByHostAndId.get(`${group.hostId}\0${member.botId}`)
    return bot ? [bot] : []
  })
  const localChatBotIds = new Set(localChatBots.map((bot) => bot.id))

  // Derive commander from the group record so strip order, star, and reply line never split from group membership.
  const commanderBotId =
    group.replyMode.kind === 'bot' &&
    groupLocalBotIds.has(group.replyMode.botId) &&
    (bots.length === 0 || localChatBotIds.has(group.replyMode.botId))
      ? group.replyMode.botId
      : null
  const commanderMemberId = commanderBotId
    ? (towerLocalBotById.get(commanderBotId)?.memberId ?? null)
    : null

  const orderedChatBots = orderOfficeMembers(localChatBots, commanderBotId)
  const inChat: OfficeChatMemberEntry<B>[] = orderedChatBots.map((bot) => ({
    bot,
    towerMemberId: towerLocalBotById.get(bot.id)?.memberId ?? null,
    isCommander: commanderBotId !== null && bot.id === commanderBotId
  }))

  const overChatCap =
    activeLocalBotCount > OFFICE_CHAT_LOCAL_MEMBER_LIMIT ||
    group.members.length >= OFFICE_CHAT_LOCAL_MEMBER_LIMIT
  const heldNotSynced = options?.heldNotSyncedMemberIds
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
      // A local bot already removed from the live bots catalog is being deleted; skip until tower sync retires it.
      if (
        bots.length > 0 &&
        !botsByHostAndId.has(`${member.source.hostId}\0${member.source.botId}`)
      ) {
        continue
      }
      const reason: OfficeNotInChatReason = overChatCap ? 'over-limit' : 'not-synced'
      if (reason === 'not-synced' && heldNotSynced?.has(member.memberId)) {
        continue
      }
      notInChat.push({
        memberId: member.memberId,
        employeeNo: member.employeeNo,
        name: resolveMemberName(member, botsByHostAndId),
        reason
      })
    }
  }

  // Only count unresolved group members before bots load; deleted bots drop out with their faces.
  const unresolvedBeforeCatalogLoad =
    bots.length === 0
      ? group.members.filter(
          (member) =>
            !botsByHostAndId.has(`${group.hostId}\0${member.botId}`) &&
            (towerState === null || towerLocalBotById.has(member.botId))
        ).length
      : 0
  const inChatCount = inChat.length + unresolvedBeforeCatalogLoad
  return {
    commanderBotId,
    commanderMemberId,
    inChat,
    notInChat,
    peopleCount: inChatCount + notInChat.length
  }
}
