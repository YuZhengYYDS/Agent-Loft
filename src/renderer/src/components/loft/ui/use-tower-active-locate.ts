// Tracks active locate requests made during floor open/close animations and corrects viewport scroll once settled.
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { TowerFloorView } from '../tower-view-contract'
import { floorContainsMember, floorStableKey } from './tower-floor-choreography'
import { isEditableKeyboardTarget } from './tower-navigation'
import { resolveTowerVerticalScrollRoot, type TowerScrollRootKind } from './tower-scroll-root'

type PendingLocateTarget = {
  floorKey: string
  memberId: string | null
}

const PREMOUNT_BUFFER_PX = 420
const FALLBACK_NEIGHBOR_RADIUS = 2

const STAGE_SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' '
])

function collectTargetViewportFloorKeys(
  floors: readonly TowerFloorView[],
  targetKey: string,
  floorElements: ReadonlyMap<string, HTMLDivElement>,
  scrollEl: HTMLElement | null
): string[] {
  const targetIdx = floors.findIndex((floor) => floorStableKey(floor) === targetKey)
  if (targetIdx === -1) {
    return [targetKey]
  }
  const targetEl = floorElements.get(targetKey)
  if (scrollEl && targetEl) {
    const scrollRect = scrollEl.getBoundingClientRect()
    const elRect = targetEl.getBoundingClientRect()
    const clientHeight = scrollEl.clientHeight || scrollRect.height
    if (clientHeight > 0 && elRect.height > 0) {
      const elTop = elRect.top - scrollRect.top + scrollEl.scrollTop
      const elBottom = elTop + elRect.height
      let targetScrollTop = scrollEl.scrollTop
      if (elTop < scrollEl.scrollTop) {
        targetScrollTop = elTop
      } else if (elBottom > scrollEl.scrollTop + clientHeight) {
        targetScrollTop = elBottom - clientHeight
      }
      const maxScroll = Math.max(0, scrollEl.scrollHeight - clientHeight)
      targetScrollTop = Math.max(0, Math.min(maxScroll, targetScrollTop))
      const windowTop = Math.min(elTop, targetScrollTop) - PREMOUNT_BUFFER_PX
      const windowBottom = Math.max(elBottom, targetScrollTop + clientHeight) + PREMOUNT_BUFFER_PX
      const keys: string[] = []
      for (const floor of floors) {
        const key = floorStableKey(floor)
        const el = floorElements.get(key)
        if (!el) {
          continue
        }
        const rect = el.getBoundingClientRect()
        const top = rect.top - scrollRect.top + scrollEl.scrollTop
        if (top + rect.height >= windowTop && top <= windowBottom) {
          keys.push(key)
        }
      }
      if (keys.length > 0) {
        return keys
      }
    }
  }
  const start = Math.max(0, targetIdx - FALLBACK_NEIGHBOR_RADIUS)
  const end = Math.min(floors.length - 1, targetIdx + FALLBACK_NEIGHBOR_RADIUS)
  return floors.slice(start, end + 1).map(floorStableKey)
}

export function setMapEntry<K, V>(map: Map<K, V>, key: K, value: V | null): void {
  if (value) {
    map.set(key, value)
  } else {
    map.delete(key)
  }
}

export type UseTowerActiveLocateOptions = {
  scrollRef: React.RefObject<HTMLDivElement | null>
  scrollRootKind?: TowerScrollRootKind
  floorElementsRef: React.RefObject<Map<string, HTMLDivElement>>
  floorsRef: React.RefObject<readonly TowerFloorView[]>
  ensureFloorsMounted: (floorKeys: readonly string[], sync?: boolean) => void
  isFloorMounted?: (floorKey: string) => boolean
  animate: boolean
  hasActiveAnimations: () => boolean
}

export type TowerActiveLocateCallbacks = {
  onProgrammaticScroll: (scrollTop: number) => void
  onAnimationsSettled: (committedFloors?: readonly TowerFloorView[], sync?: boolean) => void
  onClearPendingLocate: () => void
}

export function useTowerActiveLocate({
  scrollRef,
  scrollRootKind = 'stage',
  floorElementsRef,
  floorsRef,
  ensureFloorsMounted,
  isFloorMounted,
  animate,
  hasActiveAnimations
}: UseTowerActiveLocateOptions): {
  locateFloor: (floor: number, memberId?: string | null) => void
  notifyProgrammaticScroll: (scrollTop: number) => void
  callbacks: TowerActiveLocateCallbacks
} {
  const pendingLocateRef = useRef<PendingLocateTarget | null>(null)
  const expectedScrollTopRef = useRef(0)

  const notifyProgrammaticScroll = useCallback((scrollTop: number): void => {
    expectedScrollTopRef.current = scrollTop
  }, [])

  const clearPendingLocate = useCallback((): void => {
    pendingLocateRef.current = null
  }, [])

  const locateFloor = useCallback(
    (floor: number, memberId?: string | null): void => {
      const match = floorsRef.current.find((entry) => entry.floor === floor)
      if (!match) {
        return
      }
      const key = floorStableKey(match)
      const element = floorElementsRef.current.get(key)
      if (!element) {
        return
      }
      const scrollEl = resolveTowerVerticalScrollRoot(scrollRef.current, scrollRootKind)
      const targetAlreadyMounted = isFloorMounted ? isFloorMounted(key) : true
      const neighborhoodKeys = collectTargetViewportFloorKeys(
        floorsRef.current,
        key,
        floorElementsRef.current,
        scrollEl
      )
      // Synchronously mount and paint target + viewport neighbors before scrolling so frame 0 has zero blank rooms.
      ensureFloorsMounted(neighborhoodKeys, true)
      const animating = hasActiveAnimations()
      if (animating) {
        const prev = pendingLocateRef.current
        const resolvedMemberId =
          memberId !== undefined ? memberId : prev?.floorKey === key ? prev.memberId : null
        pendingLocateRef.current = { floorKey: key, memberId: resolvedMemberId }
        element.scrollIntoView({ block: 'nearest', behavior: 'auto' })
        if (scrollEl) {
          expectedScrollTopRef.current = scrollEl.scrollTop
        }
        return
      }
      pendingLocateRef.current = null
      // Smooth-scroll only when the target is already within the mounted viewport+buffer range; jump directly otherwise.
      const behavior = animate && targetAlreadyMounted ? 'smooth' : 'auto'
      element.scrollIntoView({ block: 'nearest', behavior })
      if (scrollEl) {
        expectedScrollTopRef.current = scrollEl.scrollTop
      }
    },
    [
      animate,
      ensureFloorsMounted,
      floorElementsRef,
      floorsRef,
      hasActiveAnimations,
      isFloorMounted,
      scrollRef,
      scrollRootKind
    ]
  )

  const flushLocateAfterSettlement = useCallback(
    (committedFloors?: readonly TowerFloorView[], sync = true): void => {
      const pending = pendingLocateRef.current
      pendingLocateRef.current = null
      if (!pending) {
        return
      }
      const liveFloors = committedFloors ?? floorsRef.current
      const targetFloor =
        pending.memberId !== null
          ? liveFloors.find((floor) => floorContainsMember(floor, pending.memberId))
          : liveFloors.find((floor) => floorStableKey(floor) === pending.floorKey)
      if (!targetFloor) {
        return
      }
      const targetKey = floorStableKey(targetFloor)
      const element = floorElementsRef.current.get(targetKey)
      if (!element) {
        return
      }
      const scrollEl = resolveTowerVerticalScrollRoot(scrollRef.current, scrollRootKind)
      const neighborhoodKeys = collectTargetViewportFloorKeys(
        liveFloors,
        targetKey,
        floorElementsRef.current,
        scrollEl
      )
      ensureFloorsMounted(neighborhoodKeys, sync)
      element.scrollIntoView({ block: 'nearest', behavior: 'auto' })
      if (scrollEl) {
        expectedScrollTopRef.current = scrollEl.scrollTop
      }
    },
    [ensureFloorsMounted, floorElementsRef, floorsRef, scrollRef, scrollRootKind]
  )

  useEffect(() => {
    const scrollEl = resolveTowerVerticalScrollRoot(scrollRef.current, scrollRootKind)
    if (!scrollEl) {
      return
    }
    const cancel = (): void => {
      pendingLocateRef.current = null
    }
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target === scrollEl) {
        cancel()
      }
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!STAGE_SCROLL_KEYS.has(event.key) || isEditableKeyboardTarget(event.target)) {
        return
      }
      if (event.target instanceof HTMLElement && event.target.closest('[data-tower-seat]')) {
        return
      }
      cancel()
    }
    const onScroll = (): void => {
      if (
        pendingLocateRef.current !== null &&
        Math.abs(scrollEl.scrollTop - expectedScrollTopRef.current) > 2
      ) {
        cancel()
      }
    }
    scrollEl.addEventListener('wheel', cancel, { passive: true })
    scrollEl.addEventListener('touchstart', cancel, { passive: true })
    scrollEl.addEventListener('touchmove', cancel, { passive: true })
    scrollEl.addEventListener('pointerdown', onPointerDown, { passive: true })
    scrollEl.addEventListener('keydown', onKeyDown, { passive: true })
    scrollEl.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      pendingLocateRef.current = null
      scrollEl.removeEventListener('wheel', cancel)
      scrollEl.removeEventListener('touchstart', cancel)
      scrollEl.removeEventListener('touchmove', cancel)
      scrollEl.removeEventListener('pointerdown', onPointerDown)
      scrollEl.removeEventListener('keydown', onKeyDown)
      scrollEl.removeEventListener('scroll', onScroll)
    }
  }, [scrollRef, scrollRootKind])

  const callbacks = useMemo<TowerActiveLocateCallbacks>(
    () => ({
      onProgrammaticScroll: notifyProgrammaticScroll,
      onAnimationsSettled: flushLocateAfterSettlement,
      onClearPendingLocate: clearPendingLocate
    }),
    [clearPendingLocate, flushLocateAfterSettlement, notifyProgrammaticScroll]
  )

  return { locateFloor, notifyProgrammaticScroll, callbacks }
}
