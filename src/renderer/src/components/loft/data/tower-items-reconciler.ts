import type { OpenItemsRef } from './tower-open-items-store'

export type ItemsReconcilerDeps<R extends OpenItemsRef> = {
  keyOf: (ref: R) => string
  /** An ordinary member's read, and letting go of it. */
  open: { request: (ref: R) => void; forget: (key: string) => void }
  /** The commander's shared read: subscribing to it, which returns the unsubscribe, and asking for it. */
  commander: { subscribe: (ref: R) => () => void; request: (ref: R) => void }
}

/**
 * Keeps one subscription and one first read per bot identity (host and bot id): a bot that stays in the list
 * is never touched again, however the list around it changes.
 */
export function createItemsReconciler<R extends OpenItemsRef>(
  deps: ItemsReconcilerDeps<R>
): {
  reconcile: (refs: readonly R[], commanderKey: string) => void
  refs: () => readonly R[]
  isCommander: (key: string) => boolean
  clear: () => void
} {
  const held = new Map<string, { ref: R; commander: boolean; stop: () => void }>()
  const drop = (key: string): void => {
    const entry = held.get(key)
    if (!entry) {
      return
    }
    held.delete(key)
    entry.stop()
    if (!entry.commander) {
      deps.open.forget(key)
    }
  }
  return {
    reconcile(refs, commanderKey) {
      const next = new Map(refs.map((ref) => [deps.keyOf(ref), ref]))
      for (const [key, entry] of held) {
        if (!next.has(key) || entry.commander !== (key === commanderKey)) {
          drop(key)
        }
      }
      for (const [key, ref] of next) {
        if (held.has(key)) {
          continue
        }
        const commander = key === commanderKey
        held.set(key, {
          ref,
          commander,
          stop: commander ? deps.commander.subscribe(ref) : () => {}
        })
        if (commander) {
          deps.commander.request(ref)
        } else {
          deps.open.request(ref)
        }
      }
    },
    refs: () => [...held.values()].map((entry) => entry.ref),
    isCommander: (key) => held.get(key)?.commander === true,
    clear() {
      for (const key of held.keys()) {
        drop(key)
      }
    }
  }
}
