// Tracks active locate requests made during floor open/close animations and corrects viewport scroll once settled.
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { TowerFloorView } from '../tower-view-contract'
import { floorContainsMember, floorStableKey } from './tower-floor-choreography'
import { applyRelativeScrollDelta, type FloorSlotAnimation } from './tower-floor-motion'

type PendingLocateTarget = {
  floorKey: string
  memberId: string | null
}

const STAGE_SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' '
])

export function setMapEntry<K, V>(map: Map<K, V>, key: K, value: V | null): void {
  if (value) {
    map.set(key, value)
  } else {
    map.delete(key)
  }
}

export function observeScrollStageMetrics(
  scrollEl: HTMLDivElement,
  onScroll: () => void,
  onResize: () => void
): () => void {
  scrollEl.addEventListener('scroll', onScroll, { passive: true })
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null
  observer?.observe(scrollEl)
  return () => {
    scrollEl.removeEventListener('scroll', onScroll)
    observer?.disconnect()
  }
}

export function useScrollStageMetrics(
  scrollRef: React.RefObject<HTMLDivElement | null>,
  activeAnimsRef: React.RefObject<Map<number, FloorSlotAnimation>>,
  onProgrammaticScroll: (scrollTop: number) => void
): {
  syncScrollMetrics: (scrollEl: HTMLDivElement | null) => void
  applyScrollDelta: (scrollEl: HTMLDivElement, beforeTop: number, fallbackTop?: number) => void
} {
  const prevScrollHeightRef = useRef(0)
  const lastScrollTopRef = useRef(0)

  const syncScrollMetrics = useCallback((scrollEl: HTMLDivElement | null): void => {
    if (scrollEl) {
      prevScrollHeightRef.current = scrollEl.scrollHeight
      lastScrollTopRef.current = scrollEl.scrollTop
    }
  }, [])

  const applyScrollDelta = useCallback(
    (scrollEl: HTMLDivElement, beforeTop: number, fallbackTop?: number): void => {
      const synced = applyRelativeScrollDelta(
        scrollEl,
        prevScrollHeightRef.current,
        beforeTop,
        fallbackTop ?? lastScrollTopRef.current
      )
      prevScrollHeightRef.current = synced.nextScrollHeight
      lastScrollTopRef.current = synced.nextScrollTop
      onProgrammaticScroll(synced.nextScrollTop)
    },
    [onProgrammaticScroll]
  )

  useEffect(() => {
    const scrollEl = scrollRef.current
    if (!scrollEl) {
      return
    }
    return observeScrollStageMetrics(
      scrollEl,
      () => {
        lastScrollTopRef.current = scrollEl.scrollTop
      },
      () => {
        if (activeAnimsRef.current.size === 0) {
          syncScrollMetrics(scrollEl)
        }
      }
    )
  }, [activeAnimsRef, scrollRef, syncScrollMetrics])

  return { syncScrollMetrics, applyScrollDelta }
}

export type UseTowerActiveLocateOptions = {
  scrollRef: React.RefObject<HTMLDivElement | null>
  floorElementsRef: React.RefObject<Map<string, HTMLDivElement>>
  floorsRef: React.RefObject<readonly TowerFloorView[]>
  ensureFloorsMounted: (floorKeys: readonly string[]) => void
  animate: boolean
  hasActiveAnimations: () => boolean
}

export type TowerActiveLocateCallbacks = {
  onProgrammaticScroll: (scrollTop: number) => void
  onAnimationsSettled: (committedFloors?: readonly TowerFloorView[]) => void
  onClearPendingLocate: () => void
}

export function useTowerActiveLocate({
  scrollRef,
  floorElementsRef,
  floorsRef,
  ensureFloorsMounted,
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
      ensureFloorsMounted([key])
      const animating = hasActiveAnimations()
      if (animating) {
        const prev = pendingLocateRef.current
        const resolvedMemberId =
          memberId !== undefined ? memberId : prev?.floorKey === key ? prev.memberId : null
        pendingLocateRef.current = { floorKey: key, memberId: resolvedMemberId }
        element.scrollIntoView({ block: 'nearest', behavior: 'auto' })
        if (scrollRef.current) {
          expectedScrollTopRef.current = scrollRef.current.scrollTop
        }
        return
      }
      pendingLocateRef.current = null
      element.scrollIntoView({ block: 'nearest', behavior: animate ? 'smooth' : 'auto' })
      if (scrollRef.current) {
        expectedScrollTopRef.current = scrollRef.current.scrollTop
      }
    },
    [animate, ensureFloorsMounted, floorElementsRef, floorsRef, hasActiveAnimations, scrollRef]
  )

  const flushLocateAfterSettlement = useCallback(
    (committedFloors?: readonly TowerFloorView[]): void => {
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
      ensureFloorsMounted([targetKey])
      element.scrollIntoView({ block: 'nearest', behavior: 'auto' })
      if (scrollRef.current) {
        expectedScrollTopRef.current = scrollRef.current.scrollTop
      }
    },
    [ensureFloorsMounted, floorElementsRef, floorsRef, scrollRef]
  )

  useEffect(() => {
    const scrollEl = scrollRef.current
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
      if (event.target === scrollEl && STAGE_SCROLL_KEYS.has(event.key)) {
        cancel()
      }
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
    scrollEl.addEventListener('touchmove', cancel, { passive: true })
    scrollEl.addEventListener('pointerdown', onPointerDown, { passive: true })
    scrollEl.addEventListener('keydown', onKeyDown, { passive: true })
    scrollEl.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      pendingLocateRef.current = null
      scrollEl.removeEventListener('wheel', cancel)
      scrollEl.removeEventListener('touchmove', cancel)
      scrollEl.removeEventListener('pointerdown', onPointerDown)
      scrollEl.removeEventListener('keydown', onKeyDown)
      scrollEl.removeEventListener('scroll', onScroll)
    }
  }, [scrollRef])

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
