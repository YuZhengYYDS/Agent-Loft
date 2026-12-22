import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react'
import { botRefKey } from '@/lib/bot-hosts'
import { onBotsChanged } from '@/lib/bots-changed-window-event'
import { onBotDocumentVisibilityChange } from '@/components/bots/bot-visibility-listener'
import { botItemsHostRead } from '@/components/bots/items/use-bot-items'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotItem } from '../../../../../shared/bots/bot-items'

const NO_ITEMS: ReadonlyMap<string, readonly BotItem[]> = new Map()

/**
 * The open items of each given bot, from the app's shared Items read (bots.items.owner.list is per bot;
 * no call lists every bot's). One window listener and one visibility listener serve all bots, and each
 * bot is re-read only when a notice names it with an `items` or `workers` change.
 */
export function useTowerBotItems(bots: readonly Bot[]): ReadonlyMap<string, readonly BotItem[]> {
  const key = bots.map(botRefKey).join('\n')
  // Keyed by the bots' refs, so a new array of the same bots neither resubscribes nor re-reads.
  // oxlint-disable-next-line react-hooks/exhaustive-deps
  const refs = useMemo(() => bots.map((bot) => ({ hostId: bot.hostId, id: bot.id })), [key])
  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = refs.map((ref) => botItemsHostRead.subscribe(ref, listener))
      const readAll = (): void => refs.forEach((ref) => botItemsHostRead.request(ref))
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
              botItemsHostRead.request(ref, botItemsHostRead.partsOf(scope, ref))
            } else {
              missed = true
              botItemsHostRead.noteMissed(ref)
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
        stopNotices()
        stopVisible()
      }
    },
    [refs]
  )
  const last = useRef<{
    lists: readonly (readonly BotItem[] | null)[]
    map: ReadonlyMap<string, readonly BotItem[]>
  }>({ lists: [], map: NO_ITEMS })
  const getSnapshot = useCallback(() => {
    const lists = refs.map((ref) => botItemsHostRead.snapshot(botRefKey(ref))?.items ?? null)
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
  }, [refs])
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
