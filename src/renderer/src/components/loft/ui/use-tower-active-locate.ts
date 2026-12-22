// Tracks active locate requests made during floor open/close animations and corrects viewport scroll once settled.
import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { TowerFloorView } from '../tower-view-contract'
import { floorContainsMember, floorStableKey } from './tower-floor-choreography'
import { isEditableKeyboardTarget } from './tower-navigation'
import {
  applyLocateScroll,
  collectTargetViewportFloorKeys,
  computeLocateScrollPlan
} from './tower-locate-geometry'
import { resolveTowerVerticalScrollRoot, type TowerScrollRootKind } from './tower-scroll-root'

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
  locateFloor: (floor: number, memberId?: string | null, focusPlateEl?: HTMLElement | null) => void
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

  const scrollAndMountFloor = useCallback(
    (
      liveFloors: readonly TowerFloorView[],
      key: string,
      element: HTMLElement,
      behavior: ScrollBehavior,
      sync: boolean,
      focusPlateEl?: HTMLElement | null
    ): void => {
      const stageEl = scrollRef.current
      const scrollEl = resolveTowerVerticalScrollRoot(stageEl, scrollRootKind)
      const plan = computeLocateScrollPlan(scrollEl, element, focusPlateEl)
      const neighborhoodKeys = collectTargetViewportFloorKeys(
        liveFloors,
        key,
        floorElementsRef.current,
        scrollEl,
        plan
      )
      // Synchronously mount and paint target + viewport neighbors before scrolling so frame 0 has zero blank rooms.
      ensureFloorsMounted(neighborhoodKeys, sync)
      const nextTop = applyLocateScroll(scrollEl, stageEl, element, plan, behavior, focusPlateEl)
      if (scrollEl) {
        expectedScrollTopRef.current = nextTop
      }
    },
    [ensureFloorsMounted, floorElementsRef, scrollRef, scrollRootKind]
  )

  const locateFloor = useCallback(
    (floor: number, memberId?: string | null, focusPlateEl?: HTMLElement | null): void => {
      const match = floorsRef.current.find((entry) => entry.floor === floor)
      if (!match) {
        return
      }
      const key = floorStableKey(match)
      const element = floorElementsRef.current.get(key)
      if (!element) {
        return
      }
      const targetAlreadyMounted = isFloorMounted ? isFloorMounted(key) : true
      const animating = hasActiveAnimations()
      if (animating) {
        const prev = pendingLocateRef.current
        const resolvedMemberId =
          memberId !== undefined ? memberId : prev?.floorKey === key ? prev.memberId : null
        pendingLocateRef.current = { floorKey: key, memberId: resolvedMemberId }
        scrollAndMountFloor(floorsRef.current, key, element, 'auto', true, focusPlateEl)
        return
      }
      pendingLocateRef.current = null
      // Smooth-scroll only when the target is already within the mounted viewport+buffer range; jump directly otherwise.
      const behavior = animate && targetAlreadyMounted ? 'smooth' : 'auto'
      scrollAndMountFloor(floorsRef.current, key, element, behavior, true, focusPlateEl)
    },
    [animate, floorElementsRef, floorsRef, hasActiveAnimations, isFloorMounted, scrollAndMountFloor]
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
      scrollAndMountFloor(liveFloors, targetKey, element, 'auto', sync)
    },
    [floorElementsRef, floorsRef, scrollAndMountFloor]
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
