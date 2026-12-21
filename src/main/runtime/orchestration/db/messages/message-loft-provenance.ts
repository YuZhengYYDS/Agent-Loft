import type { WorkerSettings } from '../../../../../shared/orchestration/workers/worker-settings'
import { OrchestrationError } from '../../orchestration-error'
import { isBotItemMailSender } from '../../../../../shared/bots/bot-item-mail-sender'
import { LEGACY_SIDE_CHAT_MAIL_SENDER } from '../../../../../shared/legacy/orca-persisted-names'
import { SIDE_CHAT_MAIL_SENDER } from '../../../../../shared/orchestration/loft-mail-senders'

export const BOT_SIDE_CHAT_NOTICE_SENDER = SIDE_CHAT_MAIL_SENDER

/** Both names: 1.7.x hosts still send the old one, and neither may be posed as. */
export function isSideChatNoticeSender(from: string | undefined): boolean {
  return from === BOT_SIDE_CHAT_NOTICE_SENDER || from === LEGACY_SIDE_CHAT_MAIL_SENDER
}

export type LoftAuthoredMail = 'item-mail' | 'bot-request' | 'side-chat-notice'

/** The sender and payload of mail some caller wrote: it may not pose as Agent Loft's own item mail or
 *  carry a bot request's field, which make a receiver admit the payload's image paths. */
export function callerMailProvenance(msg: {
  from: string
  payload?: string
  workerSettings?: WorkerSettings
  loftAuthored?: LoftAuthoredMail
}): string | undefined {
  const { from, payload, loftAuthored } = msg
  if (
    loftAuthored !== 'item-mail' &&
    loftAuthored !== 'side-chat-notice' &&
    (isBotItemMailSender(from) || isSideChatNoticeSender(from))
  ) {
    throw new OrchestrationError('invalid_argument', `${from} is Agent Loft's own sender.`)
  }
  if (!payload) {
    return payload
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(payload)
  } catch {
    return payload
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return payload
  }
  const reserved = (key: string) =>
    key === 'workerSettings' ||
    key.startsWith('workerSettings.') ||
    (!loftAuthored && key === 'botRequest')
  if (!msg.workerSettings && !Object.keys(parsed).some(reserved)) {
    return payload
  }
  const clean = Object.fromEntries(Object.entries(parsed).filter(([key]) => !reserved(key)))
  if (msg.workerSettings) {
    clean.workerSettings = msg.workerSettings
  }
  return JSON.stringify(clean)
}
