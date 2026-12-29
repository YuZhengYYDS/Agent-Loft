import type { LoftRuntimeService } from '../runtime/loft-runtime'
import { runtimeBotGroups } from './bot-group-runtime'

/** The bot's seats in group rooms and threads (background chats without tabs), for Activity worker attribution. */
export function botGroupActivitySessions(
  runtime: LoftRuntimeService,
  botId: string
): readonly { sessionId: string; title: string }[] {
  if (!runtime.bots.enabled()) {
    return []
  }
  try {
    return runtimeBotGroups(runtime)
      .store.list()
      .flatMap((group) => [
        ...group.members
          .filter((member) => member.botId === botId)
          .map((member) => ({ sessionId: member.sessionId, title: group.name })),
        ...(group.threads ?? []).flatMap((thread) =>
          thread.members
            .filter((member) => member.botId === botId)
            .map((member) => ({
              sessionId: member.sessionId,
              title: thread.title?.trim() || group.name
            }))
        )
      ])
  } catch (error) {
    console.error('[bots] failed to read group seats for Activity:', error)
    return []
  }
}
