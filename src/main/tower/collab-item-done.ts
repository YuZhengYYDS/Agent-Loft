// Living Pixel Tower: walks the bot items' "changed to done" events in event order, a batch at a time
// and to the end. The item store runs in the bots DB worker, so every read here is off this thread.
import type { BotItemDoneEvent } from '../bots/bot-item-done-events'

/** How many done events one read returns; more are read batch after batch, never dropped. */
export const TOWER_COLLAB_ITEM_EVENT_BATCH = 200

/** The bot items store as the main process reaches it. */
export type TowerCollabItemReader = {
  lastEventId(): Promise<number>
  doneEvents(afterId: number, throughId: number, limit: number): Promise<BotItemDoneEvent[]>
}

/**
 * Hands over every done event after `cursor`, oldest first, until no event is left unread. Each call
 * of `examined` covers a range read whole: all events up to `examinedThrough` are either in this or
 * an earlier batch, or are not done events. It stops when `examined` resolves false, and before
 * any read once `wanted` says nobody is watching.
 */
export async function walkItemDoneEvents(
  store: TowerCollabItemReader,
  cursor: number,
  examined: (events: BotItemDoneEvent[], examinedThrough: number) => Promise<boolean>,
  wanted: () => boolean,
  batchSize = TOWER_COLLAB_ITEM_EVENT_BATCH
): Promise<void> {
  let after = cursor
  for (;;) {
    if (!wanted()) {
      return
    }
    const newest = await store.lastEventId()
    if (newest <= after) {
      return
    }
    for (;;) {
      if (!wanted()) {
        return
      }
      const events = await store.doneEvents(after, newest, batchSize)
      const more = events.length >= batchSize
      // A full batch may have left some behind: only what it reached is known to be read.
      const through = more ? events.at(-1)!.id : newest
      if (through <= after || events.some((event) => event.id <= after || event.id > through)) {
        throw new Error(`Item events after ${after} did not come back in order`)
      }
      if (!(await examined(events, through))) {
        return
      }
      after = through
      if (!more) {
        break
      }
    }
  }
}
