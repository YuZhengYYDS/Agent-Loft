import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { BotGroup } from '../../../shared/bots/bot-group'
import { isOfficeManagedGroup } from '../../../shared/bots/office-group'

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
