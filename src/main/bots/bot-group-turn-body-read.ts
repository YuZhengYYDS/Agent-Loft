// The body a member's room turn sends, read when it is sent: the Office adds its roster then.
import type { BotGroupMessage, BotGroupTurn } from '../../shared/bots/bot-group'
import { isOfficeManagedGroup } from '../../shared/bots/office-group'
import { officeTurnContextNow } from '../tower/office-roster-context'
import type { BotGroupRuntime } from './bot-group-runtime'
import { botGroupTurnBody } from './bot-group-turn-body'
import type { BotRunFields } from './bot-run-message-body'

export async function readGroupTurnBody(
  groups: BotGroupRuntime,
  message: BotGroupMessage,
  turn: BotGroupTurn,
  context: string,
  run: BotRunFields | undefined
): Promise<ReturnType<typeof botGroupTurnBody>> {
  // A hand-off serves the person's post it continues, whose words and images it carries.
  const original =
    (message.mentioned && message.rootRequestId && groups.store.message(message.rootRequestId)) ||
    message
  const group = groups.store.get(message.groupId)
  const office = isOfficeManagedGroup(group)
    ? await officeTurnContextNow(group, turn.botId, groups.runtime.bots)
    : ''
  return botGroupTurnBody({
    message,
    original,
    botName: turn.botName,
    roomName: group.name,
    context,
    run,
    office
  })
}
