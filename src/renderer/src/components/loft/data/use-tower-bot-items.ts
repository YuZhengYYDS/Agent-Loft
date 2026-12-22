import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react'
import { botRefKey, callBotRpc } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { onBotDocumentVisibilityChange } from '@/components/bots/bot-visibility-listener'
import { botItemsHostRead, type BotItemsRead } from '@/components/bots/items/use-bot-items'
import {
  createOpenItemsStore,
  openItemsListParams,
  type OpenItemsRef
} from './tower-open-items-store'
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

/**
 * The open items of each given bot (bots.items.owner.list is per bot; no call lists every bot's). Ordinary
 * members read open items only, at most a few at a time; the commander takes the app's shared Items read, which
 * also pages Closed for the board. One window listener and one visibility listener serve all bots, and each bot
 * is re-read only when a notice names it with an `items` or `workers` change.
 */
export function useTowerBotItems(
  bots: readonly Bot[],
  commanderKey: string = NO_COMMANDER
): ReadonlyMap<string, readonly BotItem[]> {
  const key = bots.map(botRefKey).join('\n')
  // Keyed by the bots' refs, so a new array of the same bots neither resubscribes nor re-reads.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const refs = useMemo(() => bots.map((bot) => ({ hostId: bot.hostId, id: bot.id })), [key])
  const store = useMemo(() => createOpenItemsStore({ read: readOpenItems, keyOf: botRefKey }), [])
  const subscribe = useCallback(
    (listener: () => void) => {
      const isCommander = (ref: OpenItemsRef): boolean => botRefKey(ref) === commanderKey
      const stops = refs.flatMap((ref) =>
        isCommander(ref) ? [botItemsHostRead.subscribe(ref, listener)] : []
      )
      stops.push(store.subscribe(listener))
      const request = (ref: OpenItemsRef, scope?: Parameters<typeof botItemsHostRead.partsOf>[0]) =>
        isCommander(ref)
          ? botItemsHostRead.request(ref, botItemsHostRead.partsOf(scope, ref))
          : store.request(ref)
      const readAll = (): void => refs.forEach((ref) => request(ref))
      readAll()
      let missed = false
      const stopNotices = onBotsChanged(
        (hostId, scope) => {
          const named = (id: string): boolean => !scope?.botIds || scope.botIds.includes(id)
          for (const ref of refs) {
            if (ref.hostId !== hostId || !named(ref.id)) {
              continue
            }
            if (document.visibilityState === 'visible') {
              request(ref, scope)
            } else {
              missed = true
              if (isCommander(ref)) {
                botItemsHostRead.noteMissed(ref)
              }
            }
          }
        },
        undefined,
        { kinds: ['items', 'workers'] }
      )
      const stopVisible = onBotDocumentVisibilityChange(() => {
        if (missed && document.visibilityState === 'visible') {
          missed = false
          readAll()
        }
      })
      return () => {
        stops.forEach((stop) => stop())
        store.dispose()
        stopNotices()
        stopVisible()
      }
    },
    [refs, store, commanderKey]
  )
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
