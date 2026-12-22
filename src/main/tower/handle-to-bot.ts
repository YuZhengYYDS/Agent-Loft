// Living Pixel Tower: which of this computer's bots a mail address or a chat session is. Anything
// that is not recorded as a bot's gives null; a bot is never guessed.
import { parseLoftSessionAddress } from '../../shared/agent-session/identity/loft-session-address'
import { botOfAddress, parseBotAddress } from '../../shared/bot-roster'
import { isBotGroupMemberSession } from '../../shared/bots/bot-group'
import type { Bot } from '../../shared/bot-types'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { currentRunCoordinatorLoftSessionId } from '../runtime/orchestration/db/runs/run-coordinator-loft-session'

export type HandleToBotDeps = {
  bots: () => readonly Pick<Bot, 'id' | 'name'>[]
  /** The bot whose seat in a group room this session is, from the room's record. */
  groupMemberBot: (sessionId: string) => string | null
  /** The bot whose home this chat lives in. */
  homeChatBot: (sessionId: string) => string | null
}

const RUN_PREFIX = 'run:'

/** A chat session's bot, checked against the bots that exist now. */
export function resolveSessionToBot(
  sessionId: string | null | undefined,
  deps: HandleToBotDeps
): string | null {
  if (!sessionId) {
    return null
  }
  const botId = isBotGroupMemberSession(sessionId)
    ? deps.groupMemberBot(sessionId)
    : deps.homeChatBot(sessionId)
  return botId !== null && deps.bots().some((bot) => bot.id === botId) ? botId : null
}

/**
 * The bot at one end of a message. A session address and `bot:<name|id>` name it directly; `run:<id>`
 * is the mailbox of that Run's coordinator. `dispatch:<id>` is a worker's mailbox and a terminal
 * handle has no bot: both are null.
 */
export function resolveHandleToBot(
  handle: string | null | undefined,
  db: OrchestrationDb,
  deps: HandleToBotDeps
): string | null {
  if (!handle) {
    return null
  }
  const sessionId = parseLoftSessionAddress(handle)
  if (sessionId) {
    return resolveSessionToBot(sessionId, deps)
  }
  const botName = parseBotAddress(handle)
  if (botName) {
    return botOfAddress(deps.bots(), botName)?.id ?? null
  }
  if (handle.startsWith(RUN_PREFIX)) {
    const run = db.getRun(handle.slice(RUN_PREFIX.length))
    return run ? resolveSessionToBot(currentRunCoordinatorLoftSessionId(run), deps) : null
  }
  return null
}
