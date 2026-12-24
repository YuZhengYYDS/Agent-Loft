import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { BotGroup } from '../../../shared/bots/bot-group'
import { isOfficeManagedGroup } from '../../../shared/bots/office-group'

const OFFICE_CANONICAL_NAME = 'Office'

/** Localized display title for a group: "Office / 办公室" for the managed Office group, else `group.name`. */
export function botGroupDisplayName(
  group: Pick<BotGroup, 'name' | 'managedBy'>,
  t?: Translate
): string {
  if (isOfficeManagedGroup(group)) {
    return t ? t('office.section.title', 'Office') : translate('office.section.title', 'Office')
  }
  return group.name
}

/** Extra search aliases for a group so the managed Office group matches "Office" in every UI language. */
export function botGroupSearchAliases(
  group: Pick<BotGroup, 'managedBy'>,
  displayName: string
): readonly string[] {
  if (
    isOfficeManagedGroup(group) &&
    displayName.toLowerCase() !== OFFICE_CANONICAL_NAME.toLowerCase()
  ) {
    return [OFFICE_CANONICAL_NAME]
  }
  return []
}

/** A room's name: a thread's title (first post or owner-given), or the group's display name for the original room. */
export function botGroupRoomLabel(
  group: Pick<BotGroup, 'name' | 'threads' | 'managedBy'>,
  threadId: string | undefined,
  t?: Translate
): string {
  if (!threadId) {
    return botGroupDisplayName(group, t)
  }
  return (
    group.threads?.find((thread) => thread.id === threadId)?.title ??
    (t
      ? t('bots.groups.newThreadTab', 'New thread')
      : translate('bots.groups.newThreadTab', 'New thread'))
  )
}
