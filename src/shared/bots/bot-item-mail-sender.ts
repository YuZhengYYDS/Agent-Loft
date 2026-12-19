/** The sender item mail names. */
export const BOT_ITEM_MAIL_SENDER = 'agent-loft:items'

export const BOT_ITEM_MAIL_SENDERS = [BOT_ITEM_MAIL_SENDER, 'orca:items'] as const

export function isBotItemMailSender(value: unknown): boolean {
  return BOT_ITEM_MAIL_SENDERS.some((sender) => sender === value)
}
