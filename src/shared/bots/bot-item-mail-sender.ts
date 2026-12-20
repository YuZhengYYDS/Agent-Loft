import { LEGACY_ITEMS_MAIL_SENDER } from '../legacy/orca-persisted-names'

// legacy-read: data written by Agent Loft <=1.6.5 (1.8.0 migrates stored rows; a 1.7.x host may still send it)
export const BOT_ITEM_MAIL_SENDERS = ['agent-loft:items', LEGACY_ITEMS_MAIL_SENDER] as const

/** The sender item mail names (ITEMS_MAIL_SENDER). */
export const BOT_ITEM_MAIL_SENDER: string = BOT_ITEM_MAIL_SENDERS[0]

export function isBotItemMailSender(value: unknown): boolean {
  return BOT_ITEM_MAIL_SENDERS.some((sender) => sender === value)
}
