// Living Pixel Tower: what one observed orchestration write left stored, as an event between two
// bots. Read after the write returned, so a refused or rolled-back write reads as it ended.
import type {
  TowerCollabEventKind,
  TowerCollabEvidence
} from '../../shared/tower/tower-collab-contract'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { MessageRow } from '../runtime/orchestration/db/orchestration-records'
import { readMessageSenderDispatch } from '../runtime/orchestration/db/messages/message-sender-dispatch'
import { getRemoteDispatch } from '../runtime/orchestration/db/remote-owned/remote-dispatch-records'
import { exposeUtcTimestamp } from '../runtime/orchestration/db/utc-timestamp'
import { isBotAnswerTo } from '../runtime/rpc/methods/orchestration/messaging/bot-request-answer'
import { isRecord, type TowerCollabObservation } from './collab-orchestration-hook'
import { resolveHandleToBot, resolveSessionToBot, type HandleToBotDeps } from './handle-to-bot'

/** An event before its two bots are looked up in the tower. */
export type TowerCollabDraft = {
  id: string
  kind: TowerCollabEventKind
  at: number
  title: string | null
  evidence: TowerCollabEvidence
  fromBotId: string | null
  toBotId: string | null
  /** Bot-to-bot mail plays only between two members. */
  bothEnds?: boolean
}

const HELP_TYPES: ReadonlySet<string> = new Set(['question', 'escalation', 'decision_gate'])

function timeOf(timestamp: string | null | undefined): number | null {
  if (!timestamp) {
    return null
  }
  const ms = Date.parse(exposeUtcTimestamp(timestamp) ?? timestamp)
  return Number.isFinite(ms) ? ms : null
}

/** Whether a bot_requests record names a sender that is not one of this office's bots. */
function sentFromOutside(record: string): boolean {
  let parsed: unknown
  try {
    parsed = JSON.parse(record)
  } catch {
    return true
  }
  return (
    !isRecord(parsed) ||
    parsed.fromWorker === true ||
    parsed.fromPairedComputer !== undefined ||
    parsed.fromPairedServer !== undefined ||
    parsed.fromComputer !== undefined
  )
}

/** The event id an observation would play under, known before any read. */
export function towerCollabObservationId(observation: TowerCollabObservation): string {
  switch (observation.kind) {
    case 'dispatch':
      return `dispatch:${observation.dispatchId}`
    case 'result':
      return `result:${observation.dispatchId}`
    case 'mail':
    case 'bot-mail':
      return observation.messageId
  }
}

export function towerCollabDraft(
  db: OrchestrationDb,
  observation: TowerCollabObservation,
  bots: HandleToBotDeps
): TowerCollabDraft | null {
  switch (observation.kind) {
    case 'dispatch':
      return dispatchDraft(db, observation.dispatchId, bots)
    case 'result':
      return resultDraft(db, observation.dispatchId, observation.since, bots)
    case 'mail':
      return mailDraft(db, observation.messageId, bots)
    case 'bot-mail':
      return botMailDraft(db, observation.messageId)
  }
}

function dispatchDraft(
  db: OrchestrationDb,
  dispatchId: string,
  bots: HandleToBotDeps
): TowerCollabDraft | null {
  const dispatch = db.getDispatchContextById(dispatchId)
  const at = timeOf(dispatch?.created_at)
  if (!dispatch || at === null) {
    return null
  }
  return {
    id: `dispatch:${dispatchId}`,
    kind: 'dispatch',
    at,
    title: db.getTask(dispatch.task_id)?.task_title ?? null,
    evidence: 'orchestration-message',
    fromBotId: resolveSessionToBot(dispatch.creator_loft_session_id, bots),
    // The worker is not a member of the office.
    toBotId: null
  }
}

function resultDraft(
  db: OrchestrationDb,
  dispatchId: string,
  since: number | null,
  bots: HandleToBotDeps
): TowerCollabDraft | null {
  const dispatch = db.getDispatchContextById(dispatchId)
  const at = timeOf(dispatch?.completed_at)
  if (
    !dispatch ||
    at === null ||
    (dispatch.status !== 'completed' && dispatch.status !== 'failed') ||
    (since !== null && at < since) ||
    // Settled from a paired computer's report: that host's event, not this hook's.
    db.getFederatedDispatch(dispatchId) ||
    getRemoteDispatch(db, dispatchId)
  ) {
    return null
  }
  return {
    id: `result:${dispatchId}`,
    kind: 'result',
    at,
    title: db.getTask(dispatch.task_id)?.task_title ?? null,
    evidence: 'orchestration-message',
    fromBotId: null,
    toBotId: resolveSessionToBot(dispatch.creator_loft_session_id, bots)
  }
}

function mailDraft(
  db: OrchestrationDb,
  messageId: string,
  bots: HandleToBotDeps
): TowerCollabDraft | null {
  const message = db.getMessageById(messageId)
  const at = timeOf(message?.created_at)
  // Bot mail is named by its admission, which knows both bots.
  if (!message || at === null || db.getBotRequest(messageId)) {
    return null
  }
  // First of all: a copy of another computer's mail is never this office's event.
  const fromBotId = resolveHandleToBot(message.from_handle, db, bots)
  if (isImported(db, message, fromBotId)) {
    return null
  }
  if (message.reply_to) {
    const reply = replyDraft(db, message, at, fromBotId)
    if (reply !== undefined) {
      return reply
    }
  }
  const kind = HELP_TYPES.has(message.type)
    ? 'help-request'
    : message.type === 'handoff'
      ? 'handoff'
      : null
  if (!kind) {
    return null
  }
  return {
    id: message.id,
    kind,
    at,
    title: message.subject || null,
    evidence: 'orchestration-message',
    fromBotId,
    toBotId: resolveHandleToBot(message.to_handle, db, bots)
  }
}

/**
 * A reply to a bot's handoff or question is that request's result, but only when it is recorded as
 * the answer and its sender is known to be the bot that was asked. Agent Loft's own notice that the
 * request ended unanswered replies from that bot's address too, with no answer in it.
 * undefined: not such a reply.
 */
function replyDraft(
  db: OrchestrationDb,
  reply: MessageRow,
  at: number,
  replierBotId: string | null
): TowerCollabDraft | null | undefined {
  const original = reply.reply_to ? db.getMessageById(reply.reply_to) : undefined
  const request = original ? db.getBotRequest(original.id) : undefined
  if (!original || !request) {
    return undefined
  }
  if (
    (original.type !== 'handoff' && original.type !== 'question') ||
    request.from_bot_id === null ||
    sentFromOutside(request.record)
  ) {
    return null
  }
  if (
    !isBotAnswerTo(reply.payload, original.id) ||
    replierBotId === null ||
    replierBotId !== request.to_bot_id
  ) {
    return null
  }
  return {
    id: reply.id,
    kind: 'result',
    at,
    title: reply.subject || null,
    evidence: 'orchestration-message',
    fromBotId: request.to_bot_id,
    toBotId: request.from_bot_id,
    bothEnds: true
  }
}

function botMailDraft(db: OrchestrationDb, messageId: string): TowerCollabDraft | null {
  const request = db.getBotRequest(messageId)
  const message = db.getMessageById(messageId)
  const at = timeOf(message?.created_at)
  if (!request || !message || at === null) {
    return null
  }
  const kind =
    request.purpose === 'handoff'
      ? 'handoff'
      : request.purpose === 'question'
        ? 'help-request'
        : null
  if (!kind || request.from_bot_id === null || sentFromOutside(request.record)) {
    return null
  }
  return {
    id: message.id,
    kind,
    at,
    title: message.subject || null,
    evidence: 'orchestration-message',
    fromBotId: request.from_bot_id,
    toBotId: request.to_bot_id,
    bothEnds: true
  }
}

/** A copy of another computer's mail: stored here by an import, never sent here. */
function isImported(db: OrchestrationDb, message: MessageRow, fromBotId: string | null): boolean {
  if (db.getPeerMailMessage(message.id)) {
    return true
  }
  const sender = readMessageSenderDispatch(db, message.id)?.dispatchId
  if (sender && (db.getFederatedDispatch(sender) || getRemoteDispatch(db, sender))) {
    return true
  }
  return (
    fromBotId === null &&
    db.db.prepare('SELECT 1 FROM remote_run_links WHERE run_id = ? LIMIT 1').get(message.run_id) !==
      undefined
  )
}
