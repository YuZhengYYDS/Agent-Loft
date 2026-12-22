// Living Pixel Tower: the first time one of a bot's items went to done, read from the append-only
// item events. The item store runs in the bots DB worker, so every read here is off this thread.
import type { BotChangeScope } from '../../shared/bots/bot-change-scope'
import { BOT_ITEM_OPEN_STATUSES, type BotItemStatus } from '../../shared/bots/bot-items'
import type { BotItemEventRecord, BotItemRecord } from '../bots/bot-items-schema'

/** One read of an item's events, and how many reads one item may take. */
export const TOWER_COLLAB_ITEM_EVENT_PAGE = 200
export const TOWER_COLLAB_ITEM_EVENT_PAGES = 25
/** How many of the bot's newest done items are checked when a notice does not name its items. */
export const TOWER_COLLAB_UNNAMED_ITEM_LIMIT = 20

/** The bot items store as the main process reaches it. */
export type TowerCollabItemReader = {
  get(uid: string): Promise<BotItemRecord | null>
  events(uid: string, afterId: number, limit: number): Promise<BotItemEventRecord[]>
  list(query: {
    botId: string
    statuses: readonly BotItemStatus[]
    limit: number
    skipCounts: boolean
  }): Promise<{ items: BotItemRecord[] }>
}

export type TowerCollabFirstDone = { item: BotItemRecord; event: BotItemEventRecord }

/** The first time the item went from an open status to done; a later done is a reopened item's. */
async function firstDone(
  store: TowerCollabItemReader,
  uid: string
): Promise<BotItemEventRecord | null> {
  let afterId = 0
  for (let page = 0; page < TOWER_COLLAB_ITEM_EVENT_PAGES; page++) {
    const events = await store.events(uid, afterId, TOWER_COLLAB_ITEM_EVENT_PAGE)
    for (const event of events) {
      const { from, to } = event.data
      if (
        event.kind === 'status' &&
        to === 'done' &&
        BOT_ITEM_OPEN_STATUSES.some((status) => status === from)
      ) {
        return event
      }
    }
    if (events.length < TOWER_COLLAB_ITEM_EVENT_PAGE) {
      return null
    }
    afterId = events.at(-1)!.id
  }
  return null
}

/**
 * The first-done events, oldest first, of the items of `botId` an items notice covers. Items whose
 * every event is at or below `afterEventId` are skipped unread.
 */
export async function readFirstDones(
  store: TowerCollabItemReader,
  scope: BotChangeScope,
  botId: string,
  afterEventId: number
): Promise<TowerCollabFirstDone[]> {
  const named = scope.itemUids?.[botId]
  const items = named
    ? (await Promise.all([...new Set(named)].map((uid) => store.get(uid)))).flatMap(
        (item) => item ?? []
      )
    : (
        await store.list({
          botId,
          statuses: ['done'],
          limit: TOWER_COLLAB_UNNAMED_ITEM_LIMIT,
          skipCounts: true
        })
      ).items
  const found: TowerCollabFirstDone[] = []
  for (const item of items) {
    if (item.ownerBotId !== botId || item.lastEventId <= afterEventId) {
      continue
    }
    const event = await firstDone(store, item.uid)
    if (event) {
      found.push({ item, event })
    }
  }
  // Oldest first, so playing one never hides an earlier one behind the mark.
  return found.sort((a, b) => a.event.id - b.event.id)
}
