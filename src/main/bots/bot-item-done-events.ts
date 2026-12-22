// The "item changed to done" events of the whole file in event order, each with who held the item
// when it happened: the item row only says who holds it now.
import type SyncDatabase from '../sqlite/sync-database'

/** `person`: assigned to the owner, not to a bot. Null: the reassignments do not say. */
export type BotItemDoneOwner = { kind: 'bot'; botId: string } | { kind: 'person' } | null

export type BotItemDoneEvent = {
  id: number
  createdAt: number
  itemUid: string
  itemNumber: number
  title: string
  /** As of this event. */
  owner: BotItemDoneOwner
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function assigneeOf(data: unknown, side: 'from' | 'to'): BotItemDoneOwner {
  try {
    const parsed: unknown = JSON.parse(String(data))
    const end = isRecord(parsed) ? parsed[side] : null
    if (!isRecord(end)) {
      return null
    }
    if (end.kind === 'owner') {
      return { kind: 'person' }
    }
    return end.kind === 'bot' && typeof end.botId === 'string' && end.botId
      ? { kind: 'bot', botId: end.botId }
      : null
  } catch {
    return null
  }
}

/** The newest event of any kind, 0 with none. */
export function readLastBotItemEventId(db: SyncDatabase): number {
  return Number(db.prepare('SELECT COALESCE(MAX(id), 0) AS id FROM item_events').get()?.id ?? 0)
}

/** Every done event with an id in (afterId, throughId], oldest first, at most `limit`. */
export function readBotItemDoneEvents(
  db: SyncDatabase,
  afterId: number,
  throughId: number,
  limit: number
): BotItemDoneEvent[] {
  const rows = db
    .prepare(
      `SELECT e.id, e.created_at, e.item_uid, i.number, i.title, i.owner_bot_id,
         (SELECT r.data FROM item_events r WHERE r.item_uid = e.item_uid AND r.kind = 'reassigned'
            AND r.id < e.id ORDER BY r.id DESC LIMIT 1) AS reassigned_before,
         (SELECT r.data FROM item_events r WHERE r.item_uid = e.item_uid AND r.kind = 'reassigned'
            AND r.id > e.id ORDER BY r.id LIMIT 1) AS reassigned_after
       FROM item_events e JOIN items i ON i.uid = e.item_uid
       WHERE e.id > ? AND e.id <= ? AND e.kind = 'status' AND json_valid(e.data)
         AND json_extract(e.data, '$.to') = 'done'
       ORDER BY e.id LIMIT ?`
    )
    .all(afterId, throughId, limit)
  return rows.map((row) => ({
    id: Number(row.id),
    createdAt: Number(row.created_at),
    itemUid: String(row.item_uid),
    itemNumber: Number(row.number),
    title: String(row.title),
    // The owner changes only with a reassigned event: the last one before says who got the item,
    // else the next one says who had it, else nobody ever changed it.
    owner:
      row.reassigned_before != null
        ? assigneeOf(row.reassigned_before, 'to')
        : row.reassigned_after != null
          ? assigneeOf(row.reassigned_after, 'from')
          : { kind: 'bot', botId: String(row.owner_bot_id) }
  }))
}
