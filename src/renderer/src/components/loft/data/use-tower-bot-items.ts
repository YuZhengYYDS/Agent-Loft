import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { botRefKey, callBotRpc } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { onBotDocumentVisibilityChange } from '@/components/bots/bot-visibility-listener'
import { botItemsHostRead, type BotItemsRead } from '@/components/bots/items/use-bot-items'
import {
  createOpenItemsStore,
  openItemsListParams,
  type OpenItemsRef
} from './tower-open-items-store'
import { createItemsReconciler } from './tower-items-reconciler'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotItem } from '../../../../../shared/bots/bot-items'

const NO_ITEMS: ReadonlyMap<string, readonly BotItem[]> = new Map()

const NO_COMMANDER = ''

/** Open items only: the host still sends one Closed row, the least a read can ask for. */
async function readOpenItems(ref: OpenItemsRef): Promise<readonly BotItem[]> {
  const read = await callBotRpc<BotItemsRead>(
    ref,
    'bots.items.owner.list',
    openItemsListParams(ref.id)
  )
  return read.items
}

/** The hook's own listeners: one notice from any read reaches every subscriber. */
function createWatchers(): { notify: () => void; subscribe: (listener: () => void) => () => void } {
  const listeners = new Set<() => void>()
  return {
    notify: () => listeners.forEach((listener) => listener()),
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    }
  }
}

const openItemsRefs = (bots: readonly Bot[]): OpenItemsRef[] =>
  bots.map((bot) => ({ hostId: bot.hostId, id: bot.id }))

/**
 * The open items of each given bot (bots.items.owner.list is per bot; no call lists every bot's). Ordinary
 * members read open items only, at most a few at a time; the commander takes the app's shared Items read, which
 * also pages Closed for the board. A bot stays subscribed and read as long as it is in the list, whatever else
 * changes; one window listener and one visibility listener serve all bots, and a bot is re-read only when a
 * notice names it with an `items` or `workers` change.
 */
export function useTowerBotItems(
  bots: readonly Bot[],
  commanderKey: string = NO_COMMANDER
): ReadonlyMap<string, readonly BotItem[]> {
  const key = bots.map(botRefKey).join('\n')
  // Keyed by the bots' refs, so a new array of the same bots changes nothing.
  const [held, setHeld] = useState(() => ({ key, refs: openItemsRefs(bots) }))
  let { refs } = held
  if (held.key !== key) {
    refs = openItemsRefs(bots)
    setHeld({ key, refs })
  }
  const store = useMemo(() => createOpenItemsStore({ read: readOpenItems, keyOf: botRefKey }), [])
  const [watchers] = useState(createWatchers)
  const { notify, subscribe } = watchers
  const reconciler = useMemo(
    () =>
      createItemsReconciler({
        keyOf: botRefKey,
        open: { request: (ref) => store.request(ref), forget: (refKey) => store.forget(refKey) },
        commander: {
          subscribe: (ref) => botItemsHostRead.subscribe(ref, notify),
          request: (ref) => botItemsHostRead.request(ref)
        }
      }),
    [store, notify]
  )
  useEffect(() => reconciler.reconcile(refs, commanderKey), [reconciler, refs, commanderKey])
  useEffect(() => {
    const stopStore = store.subscribe(notify)
    const missed = new Set<string>()
    const stopNotices = onBotsChanged(
      (hostId, scope) => {
        const named = (id: string): boolean => !scope?.botIds || scope.botIds.includes(id)
        for (const ref of reconciler.refs()) {
          if (ref.hostId !== hostId || !named(ref.id)) {
            continue
          }
          const refKey = botRefKey(ref)
          const commander = reconciler.isCommander(refKey)
          if (document.visibilityState === 'visible') {
            if (commander) {
              botItemsHostRead.request(ref, botItemsHostRead.partsOf(scope, ref))
            } else {
              store.request(ref)
            }
          } else {
            missed.add(refKey)
            if (commander) {
              botItemsHostRead.noteMissed(ref)
            }
          }
        }
      },
      undefined,
      { kinds: ['items', 'workers'] }
    )
    const stopVisible = onBotDocumentVisibilityChange(() => {
      if (document.visibilityState !== 'visible') {
        return
      }
      for (const ref of reconciler.refs()) {
        const refKey = botRefKey(ref)
        if (!missed.delete(refKey)) {
          continue
        }
        if (reconciler.isCommander(refKey)) {
          botItemsHostRead.request(ref)
        } else {
          store.request(ref)
        }
      }
    })
    return () => {
      stopStore()
      stopNotices()
      stopVisible()
      reconciler.clear()
    }
  }, [store, reconciler, notify])
  const last = useRef<{
    lists: readonly (readonly BotItem[] | null)[]
    map: ReadonlyMap<string, readonly BotItem[]>
  }>({ lists: [], map: NO_ITEMS })
  const getSnapshot = useCallback(() => {
    const lists = refs.map((ref) => {
      const refKey = botRefKey(ref)
      return refKey === commanderKey
        ? (botItemsHostRead.snapshot(refKey)?.items ?? null)
        : store.snapshot(refKey)
    })
    const prev = last.current
    if (lists.length === prev.lists.length && lists.every((list, i) => list === prev.lists[i])) {
      return prev.map
    }
    const map = new Map<string, readonly BotItem[]>()
    refs.forEach((ref, i) => {
      const list = lists[i]
      if (list) {
        map.set(botRefKey(ref), list)
      }
    })
    last.current = { lists, map }
    return map
  }, [refs, store, commanderKey])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
