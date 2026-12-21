// Whom a bot's running turn acts for, as its Slack actions tell Agent Loft Cloud (item 167): another Agent Loft bot
// hears a post as that person, and a read by the owner's turn reads as the owner. Only the owner's own
// turn says owner. A request Agent Loft didn't verify as the chat itself (another session, or none it could
// verify) says none, so its post counts as no one, not even the person its turn started for.
import type { ConnectorTurnFor } from '../../shared/connectors/connector-cloud-contract'
import { isLoftSessionId } from '../../shared/agent-session/identity/loft-session-address'
import { canonicalLoftSessionId } from '../runtime/orchestration/addressing/session-lineage/canonical-loft-session-id'
import type { LoftRuntimeService } from '../runtime/loft-runtime'
import { readBotTurn } from '../runtime/rpc/methods/orchestration/messaging/bot-recipient'
import { turnActsForOwner, type BotActingTurn } from './bot-request-asker'

/** Whether two ids name one agent session, however each is spelled. */
export const sameSession = (a: string, b: string): boolean =>
  (isLoftSessionId(a) ? canonicalLoftSessionId(a) : a) ===
  (isLoftSessionId(b) ? canonicalLoftSessionId(b) : b)

/** Who asks: the host itself (a run's final result it delivers), or a request with the session Agent Loft
 *  verified it came from; `undefined` when it verified none (a paired client, or no evidence). */
export type BotTurnCaller = 'host' | { verifiedSessionId: string | undefined }

/** `known`: the running turn, when the caller already read it. */
export async function botTurnFor(
  runtime: LoftRuntimeService,
  sessionId: string,
  caller: BotTurnCaller,
  known?: BotActingTurn
): Promise<ConnectorTurnFor> {
  if (
    caller !== 'host' &&
    (caller.verifiedSessionId === undefined || !sameSession(caller.verifiedSessionId, sessionId))
  ) {
    return 'none'
  }
  try {
    const turn = known ?? (await readBotTurn(runtime, runtime.getOrchestrationDb(), sessionId)).turn
    return turnActsForOwner(turn) ? 'owner' : 'someone_else'
  } catch (error) {
    console.warn('[bots] could not read whom a turn acts for', error)
    return 'someone_else'
  }
}
