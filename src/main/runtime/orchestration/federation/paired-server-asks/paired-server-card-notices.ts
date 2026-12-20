import type { LoftRuntimeService } from '../../../loft-runtime'

/** A server's prompt came, went or moved: the agents' Needs you, Home and sidebar rows re-read.
 *  No ids: every agent's. */
export function notifyPairedServerCardsChanged(
  runtime: Pick<LoftRuntimeService, 'notifyBotsChanged'>,
  botIds?: readonly string[]
): void {
  runtime.notifyBotsChanged({ kinds: ['chats', 'bot'], ...(botIds ? { botIds } : {}) })
}
