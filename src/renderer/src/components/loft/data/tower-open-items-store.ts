import type { BotRef } from '@/lib/bot-hosts'
import type { BotItem } from '../../../../../shared/bots/bot-items'

export type OpenItemsRef = BotRef

export const TOWER_ITEM_READS_IN_FLIGHT = 4

/** An ordinary member's read: no Closed page paging, no descriptions; the host still sends one Closed row. */
export function openItemsListParams(botId: string): {
  botId: string
  summary: true
  closedLimit: 1
} {
  return { botId, summary: true, closedLimit: 1 }
}

export type OpenItemsStore = {
  /** Queues a read; asking for a bot already queued changes nothing, one running reads again after it. */
  request(ref: OpenItemsRef): void
  snapshot(key: string): readonly BotItem[] | null
  subscribe(listener: () => void): () => void
  /** Drops the queue and ignores reads still running; the store can be asked again after. */
  dispose(): void
}

/**
 * The open items of many bots, read at most `maxInFlight` at a time so a hundred bots do not fire a hundred
 * calls at once. A failed read keeps the bot's last list; a notice asks again.
 */
export function createOpenItemsStore(options: {
  read: (ref: OpenItemsRef) => Promise<readonly BotItem[]>
  keyOf: (ref: OpenItemsRef) => string
  maxInFlight?: number
}): OpenItemsStore {
  const { read, keyOf } = options
  const limit = options.maxInFlight ?? TOWER_ITEM_READS_IN_FLIGHT
  const lists = new Map<string, readonly BotItem[]>()
  const listeners = new Set<() => void>()
  const queue: OpenItemsRef[] = []
  const queued = new Set<string>()
  const running = new Set<string>()
  const again = new Map<string, OpenItemsRef>()
  let active = 0
  let generation = 0

  const pump = (): void => {
    while (active < limit && queue.length > 0) {
      const ref = queue.shift()!
      const key = keyOf(ref)
      queued.delete(key)
      running.add(key)
      active += 1
      const started = generation
      void read(ref)
        .then(
          (items) => {
            if (started === generation) {
              lists.set(key, items)
              listeners.forEach((listener) => listener())
            }
          },
          () => {}
        )
        .then(() => {
          if (started !== generation) {
            return
          }
          active -= 1
          running.delete(key)
          const next = again.get(key)
          if (next) {
            again.delete(key)
            store.request(next)
          }
          pump()
        })
    }
  }

  const store: OpenItemsStore = {
    request(ref) {
      const key = keyOf(ref)
      if (queued.has(key)) {
        return
      }
      if (running.has(key)) {
        again.set(key, ref)
        return
      }
      queued.add(key)
      queue.push(ref)
      pump()
    },
    snapshot: (key) => lists.get(key) ?? null,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    dispose() {
      generation += 1
      active = 0
      queue.length = 0
      queued.clear()
      running.clear()
      again.clear()
    }
  }
  return store
}
