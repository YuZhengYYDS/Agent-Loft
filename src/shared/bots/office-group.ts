import type { BotGroup } from './bot-group-schema'

/** True only for the single stored group owned by the Pixel Office (never matched by name). */
export function isOfficeManagedGroup(group: Pick<BotGroup, 'managedBy'>): boolean {
  return group.managedBy === 'office'
}

/** Finds the managed Office group in a group list, or null when absent. */
export function findOfficeManagedGroup<G extends Pick<BotGroup, 'managedBy'>>(
  groups: readonly G[]
): G | null {
  return groups.find(isOfficeManagedGroup) ?? null
}

/** Keeps all non-Office groups for the Bots section, preserving ordinary groups even if named "Office". */
export function filterNonOfficeBotGroups<G extends Pick<BotGroup, 'managedBy'>>(
  groups: readonly G[]
): G[] {
  return groups.filter((group) => !isOfficeManagedGroup(group))
}

/** Places the commander first while preserving the remaining members' order. */
export function orderOfficeMembers<M extends { readonly id: string }>(
  members: readonly M[],
  commanderBotId: string | null | undefined
): M[] {
  if (!commanderBotId) {
    return [...members]
  }
  const index = members.findIndex((member) => member.id === commanderBotId)
  if (index <= 0) {
    return [...members]
  }
  return [members[index]!, ...members.slice(0, index), ...members.slice(index + 1)]
}
