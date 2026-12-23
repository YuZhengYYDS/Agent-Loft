// The Office group as the pixel office says it should be, and the one change that makes it so. Pure.
import type { BotGroup, BotGroupReplyMode } from '../../shared/bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import type { TowerState } from '../../shared/tower/tower-state-contract'

/** A group holds at most this many bots of this computer (`BotGroupCreate`). */
export const OFFICE_GROUP_MAX_LOCAL_MEMBERS = 32

export const OFFICE_GROUP_NAME = 'Office'

export type OfficeGroupWanted = { botIds: string[]; replyMode: BotGroupReplyMode }

export type OfficeGroupPlan =
  | { kind: 'none' }
  | { kind: 'create'; botIds: string[]; replyMode: BotGroupReplyMode }
  | ({ kind: 'update'; groupId: string; revision: number; name: string } & OfficeGroupWanted)

/** At most one group is the Office; it is known by its flag, never by its name. */
export function findOfficeGroup<T extends Pick<BotGroup, 'managedBy'>>(
  groups: readonly T[]
): T | null {
  return groups.find((group) => group.managedBy === 'office') ?? null
}

/** Active office members that are bots on this computer and still exist: the commander first, then by
 *  employee number, cut to a group's limit. The default replier is the commander, else mentions only. */
export function wantedOfficeGroup(
  tower: Pick<TowerState, 'members' | 'commanderMemberId'>,
  localBotIds: ReadonlySet<string>
): OfficeGroupWanted {
  const seen = new Set<string>()
  const eligible = tower.members
    .filter(
      (member) =>
        member.presence === 'active' &&
        member.source.kind === 'bot' &&
        member.source.hostId === LOCAL_EXECUTION_HOST_ID &&
        localBotIds.has(member.source.botId)
    )
    .sort((a, b) => a.employeeNo - b.employeeNo)
    .flatMap((member) => {
      const botId = member.source.kind === 'bot' ? member.source.botId : ''
      return seen.has(botId) || !seen.add(botId) ? [] : [{ memberId: member.memberId, botId }]
    })
  const commander = eligible.find((member) => member.memberId === tower.commanderMemberId)
  const ordered = commander
    ? [commander, ...eligible.filter((member) => member !== commander)]
    : eligible
  const botIds = ordered.slice(0, OFFICE_GROUP_MAX_LOCAL_MEMBERS).map((member) => member.botId)
  return {
    botIds,
    replyMode: commander ? { kind: 'bot', botId: commander.botId } : { kind: 'mentions' }
  }
}

function sameReplyMode(a: BotGroupReplyMode, b: BotGroupReplyMode): boolean {
  return a.kind === b.kind && (a.kind !== 'bot' || (b.kind === 'bot' && a.botId === b.botId))
}

/** The group is made only once it can have a member: its home is set up for a member's agent. */
export function planOfficeGroup(
  wanted: OfficeGroupWanted,
  group: Pick<BotGroup, 'id' | 'name' | 'revision' | 'members' | 'replyMode'> | null
): OfficeGroupPlan {
  if (!group) {
    return wanted.botIds.length > 0
      ? { kind: 'create', botIds: wanted.botIds, replyMode: wanted.replyMode }
      : { kind: 'none' }
  }
  const actual = group.members.map((member) => member.botId)
  const membersDiffer =
    actual.length !== wanted.botIds.length ||
    actual.some((botId, index) => botId !== wanted.botIds[index])
  if (
    !membersDiffer &&
    sameReplyMode(group.replyMode, wanted.replyMode) &&
    group.name === OFFICE_GROUP_NAME
  ) {
    return { kind: 'none' }
  }
  // All in one write, so a replier that leaves never falls back to mentions on the way; a name an
  // older build gave it is put back too.
  return {
    kind: 'update',
    groupId: group.id,
    revision: group.revision,
    name: OFFICE_GROUP_NAME,
    ...wanted
  }
}
