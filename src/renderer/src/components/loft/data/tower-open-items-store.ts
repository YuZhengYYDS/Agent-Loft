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
  /** Stops caring about a bot: its queued read is dropped, a running one is left to end and its answer is not kept. */
  forget(key: string): void
  snapshot(key: string): readonly BotItem[] | null
  subscribe(listener: () => void): () => void
}

/**
 * The open items of many bots, read at most `maxInFlight` at a time, however the set of bots changes meanwhile,
 * so a hundred bots do not fire a hundred calls at once. A failed read keeps the bot's last list; a notice asks
 * again.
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
  const wanted = new Set<string>()
  const queued = new Set<string>()
  const running = new Set<string>()
  const again = new Map<string, OpenItemsRef>()

  const pump = (): void => {
    while (running.size < limit && queue.length > 0) {
      const ref = queue.shift()!
      const key = keyOf(ref)
      queued.delete(key)
      running.add(key)
      void read(ref)
        .then(
          (items) => {
            if (wanted.has(key)) {
              lists.set(key, items)
              listeners.forEach((listener) => listener())
            }
          },
          () => {}
        )
        .then(() => {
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
      wanted.add(key)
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
    forget(key) {
      wanted.delete(key)
      lists.delete(key)
      again.delete(key)
      if (queued.delete(key)) {
        queue.splice(
          queue.findIndex((ref) => keyOf(ref) === key),
          1
        )
      }
    },
    snapshot: (key) => lists.get(key) ?? null,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
  return store
}
