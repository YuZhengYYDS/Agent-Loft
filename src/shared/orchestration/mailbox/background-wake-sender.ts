import { isBotItemMailSender } from '../../bots/bot-item-mail-sender'
import { LEGACY_BACKGROUND_TASKS_MAIL_SENDER } from '../../legacy/orca-persisted-names'
import { BACKGROUND_TASKS_MAIL_SENDER } from '../loft-mail-senders'

/** Agent Loft's own sender for a chat worker's background-task wake: not the coordinator, and no new work. */
export const BACKGROUND_WAKE_SENDER = BACKGROUND_TASKS_MAIL_SENDER

/** A background job's exit wake: Agent Loft's sender, or the `loft-bg-wake` helper's name for it. */
export function isBackgroundWakeSender(from: string | undefined): boolean {
  return (
    from === BACKGROUND_WAKE_SENDER ||
    from === LEGACY_BACKGROUND_TASKS_MAIL_SENDER ||
    from === 'loft-bg-wake'
  )
}

/** The name a send is stored under: both names of a background-task wake become Agent Loft's one sender. */
export function storedSenderName(from: string | undefined): string | undefined {
  return isBackgroundWakeSender(from) ? BACKGROUND_WAKE_SENDER : from
}

/** Whether mail from this sender gets a `[Reply: ...]` line: Agent Loft's own system senders take no reply. */
export function offersReplyHint(from: string | undefined): boolean {
  return !isBotItemMailSender(from) && !isBackgroundWakeSender(from)
}
