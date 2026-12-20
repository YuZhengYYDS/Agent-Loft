import {
  LEGACY_AUTOMATIONS_MAIL_SENDER,
  LEGACY_BACKGROUND_TASKS_MAIL_SENDER,
  LEGACY_ITEM_ID_PREFIX,
  LEGACY_ITEMS_MAIL_SENDER,
  LEGACY_MAIL_TAKER,
  LEGACY_SIDE_CHAT_MAIL_SENDER
} from '../legacy/orca-persisted-names'

/** Senders Agent Loft itself writes into `from_handle`: `agent-loft:<what>`. */
export const LOFT_MAIL_SENDER_PREFIX = 'agent-loft:'
export const ITEMS_MAIL_SENDER = `${LOFT_MAIL_SENDER_PREFIX}items`
export const AUTOMATIONS_MAIL_SENDER = `${LOFT_MAIL_SENDER_PREFIX}automations`
export const BACKGROUND_TASKS_MAIL_SENDER = `${LOFT_MAIL_SENDER_PREFIX}background-tasks`
export const SIDE_CHAT_MAIL_SENDER = `${LOFT_MAIL_SENDER_PREFIX}side-chat`
/** `MailTaker.kind` and `taken_by` when Agent Loft itself took a question. */
export const LOFT_MAIL_TAKER = 'loft'

// legacy-read: senders and takers written by Agent Loft <=1.7.x; 1.8.0 migrates stored rows, a 1.7.x host still sends them.
export const LEGACY_LOFT_MAIL_SENDER_PREFIX = LEGACY_ITEM_ID_PREFIX
/** [old, new] for every sender Agent Loft itself writes. */
export const LOFT_MAIL_SENDER_RENAMES: readonly (readonly [string, string])[] = [
  [LEGACY_ITEMS_MAIL_SENDER, ITEMS_MAIL_SENDER],
  [LEGACY_AUTOMATIONS_MAIL_SENDER, AUTOMATIONS_MAIL_SENDER],
  [LEGACY_BACKGROUND_TASKS_MAIL_SENDER, BACKGROUND_TASKS_MAIL_SENDER],
  [LEGACY_SIDE_CHAT_MAIL_SENDER, SIDE_CHAT_MAIL_SENDER]
]
export const LOFT_MAIL_TAKERS = [LOFT_MAIL_TAKER, LEGACY_MAIL_TAKER] as const

/** The current name of an Agent Loft sender, for comparing a handle that may be a 1.7.x one. */
export function currentLoftMailSender(handle: string): string {
  return LOFT_MAIL_SENDER_RENAMES.find(([legacy]) => legacy === handle)?.[1] ?? handle
}

/** Whether Agent Loft itself, not an agent or a person, sent this mail. */
export function isLoftMailSender(handle: string): boolean {
  return (
    handle.startsWith(LOFT_MAIL_SENDER_PREFIX) || handle.startsWith(LEGACY_LOFT_MAIL_SENDER_PREFIX)
  )
}
