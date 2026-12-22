// Ground-anchored rAF floor expansion (0 -> full), contraction (full -> 0), construction gating, and arrival highlights.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FloorSceneHandle } from '../scene/tower-scene-contract'
import type { TowerFloorView } from '../tower-view-contract'
import {
  computeNextConstructingFloors,
  computeNextContractingFloors,
  diffTowerFloors,
  seatedMemberIdsInFloors,
  type NewlySeatedMember
} from './tower-floor-choreography'
import {
  applyAnimatedFloorDiff,
  applyRelativeScrollDelta,
  routeNewlySeatedMembers,
  settlePausedExpandHeights,
  stepFloorAnimations,
  type FloorSlotAnimation,
  type PendingConstructionEntry
} from './tower-floor-motion'
import { useTowerArrivalHighlights } from './use-tower-arrival-highlights'

export type UseTowerFloorChoreographyOptions = {
  floors: readonly TowerFloorView[]
  animate: boolean
  floorCssHeight: number
  scrollRef: React.RefObject<HTMLDivElement | null>
  floorElementsRef: React.RefObject<Map<string, HTMLDivElement>>
  contractingElementsRef: React.RefObject<Map<number, HTMLDivElement>>
  floorHandlesRef: React.RefObject<Map<number, FloorSceneHandle>>
  ensureFloorsMounted: (floorKeys: readonly string[]) => void
}

export function useTowerFloorChoreography({
  floors,
  animate,
  floorCssHeight,
  scrollRef,
  floorElementsRef,
  contractingElementsRef,
  floorHandlesRef,
  ensureFloorsMounted
}: UseTowerFloorChoreographyOptions): {
  contractingFloors: readonly TowerFloorView[]
  constructingFloors: ReadonlySet<number>
  highlightedMemberIds: ReadonlySet<string>
} {
  const animateRef = useRef(animate)
  const prevCommittedFloorsRef = useRef<readonly TowerFloorView[] | null>(null)
  const prevScrollHeightRef = useRef(0)
  const lastScrollTopRef = useRef(0)
  const activeAnimsRef = useRef<Map<number, FloorSlotAnimation>>(new Map())
  const pendingConstructionsRef = useRef<Map<number, PendingConstructionEntry>>(new Map())
  const rafIdRef = useRef<number | null>(null)

  const [trackedFloors, setTrackedFloors] = useState<readonly TowerFloorView[]>(floors)
  const [contractingFloors, setContractingFloors] = useState<readonly TowerFloorView[]>([])
  const [constructingFloors, setConstructingFloors] = useState<ReadonlySet<number>>(() => new Set())
  const { highlightedMemberIds, actions: highlightActions } = useTowerArrivalHighlights()

  // Keep removed regular floors mounted on the same commit and hide seat plates on newly constructing floors from frame 0.
  if (trackedFloors !== floors) {
    const prev = trackedFloors
    const diff = diffTowerFloors(prev, floors)
    setTrackedFloors(floors)
    let nextConstructing = constructingFloors
    if (animate) {
      const nextContracting = computeNextContractingFloors(prev, diff, contractingFloors)
      if (nextContracting !== contractingFloors) {
        setContractingFloors(nextContracting)
      }
      nextConstructing = computeNextConstructingFloors(diff, constructingFloors, contractingFloors)
      if (nextConstructing !== constructingFloors) {
        setConstructingFloors(nextConstructing)
      }
    }
    const immediate = diff.newlySeated.filter((entry) => !nextConstructing.has(entry.floor))
    if (immediate.length > 0) {
      highlightActions.addImmediate(immediate)
    }
  }

  if (!animate && (contractingFloors.length > 0 || constructingFloors.size > 0)) {
    setContractingFloors([])
    setConstructingFloors(new Set())
  }

  const syncScrollMetrics = useCallback((scrollEl: HTMLDivElement | null): void => {
    if (scrollEl) {
      prevScrollHeightRef.current = scrollEl.scrollHeight
      lastScrollTopRef.current = scrollEl.scrollTop
    }
  }, [])

  const applyScrollDelta = useCallback(
    (scrollEl: HTMLDivElement, beforeTop: number, fallbackTop: number): void => {
      const synced = applyRelativeScrollDelta(
        scrollEl,
        prevScrollHeightRef.current,
        beforeTop,
        fallbackTop
      )
      prevScrollHeightRef.current = synced.nextScrollHeight
      lastScrollTopRef.current = synced.nextScrollTop
    },
    []
  )

  const stopRaf = useCallback((): void => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = null
    }
  }, [])

  const onConstructionSettled = useCallback(
    (floorNum: number, arriving: readonly NewlySeatedMember[]): void => {
      setConstructingFloors((current) => {
        if (!current.has(floorNum)) {
          return current
        }
        const next = new Set(current)
        next.delete(floorNum)
        return next
      })
      if (animateRef.current) {
        highlightActions.schedule(arriving)
      }
    },
    [highlightActions]
  )

  const startRaf = useCallback((): void => {
    if (rafIdRef.current !== null || activeAnimsRef.current.size === 0) {
      return
    }
    const callbacks = { isAnimateActive: () => animateRef.current, onConstructionSettled }
    const step = (now: number): void => {
      rafIdRef.current = null
      const active = activeAnimsRef.current
      if (active.size === 0 || !animateRef.current) {
        return
      }
      const scrollEl = scrollRef.current
      const beforeScrollTop = scrollEl ? scrollEl.scrollTop : 0
      const completed = stepFloorAnimations(
        active,
        now,
        floorElementsRef.current,
        contractingElementsRef.current,
        floorHandlesRef.current,
        pendingConstructionsRef.current,
        callbacks
      )
      if (scrollEl) {
        applyScrollDelta(scrollEl, beforeScrollTop, beforeScrollTop)
      }
      const finishedContracts = new Set<number>()
      for (const anim of completed) {
        active.delete(anim.floorNum)
        if (anim.kind === 'contract') {
          finishedContracts.add(anim.floorNum)
        }
      }
      if (finishedContracts.size > 0) {
        setContractingFloors((current) => current.filter((f) => !finishedContracts.has(f.floor)))
      }
      if (active.size > 0) {
        rafIdRef.current = window.requestAnimationFrame(step)
      }
    }
    rafIdRef.current = window.requestAnimationFrame(step)
  }, [
    applyScrollDelta,
    contractingElementsRef,
    floorElementsRef,
    floorHandlesRef,
    onConstructionSettled,
    scrollRef
  ])

  useEffect(() => {
    const scrollEl = scrollRef.current
    if (!scrollEl) {
      return
    }
    const onScroll = (): void => {
      lastScrollTopRef.current = scrollEl.scrollTop
    }
    scrollEl.addEventListener('scroll', onScroll, { passive: true })
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (activeAnimsRef.current.size === 0) {
              syncScrollMetrics(scrollEl)
            }
          })
        : null
    observer?.observe(scrollEl)
    return () => {
      scrollEl.removeEventListener('scroll', onScroll)
      observer?.disconnect()
    }
  }, [scrollRef, syncScrollMetrics])

  useLayoutEffect(() => {
    animateRef.current = animate
    const scrollEl = scrollRef.current
    const prevFloors = prevCommittedFloorsRef.current
    if (prevFloors === null) {
      prevCommittedFloorsRef.current = floors
      syncScrollMetrics(scrollEl)
      return
    }
    const diff = diffTowerFloors(prevFloors, floors)
    prevCommittedFloorsRef.current = floors
    const active = activeAnimsRef.current
    const pendingConstructions = pendingConstructionsRef.current
    const hadActiveAnims = active.size > 0

    if (!animate) {
      stopRaf()
      settlePausedExpandHeights(
        active,
        pendingConstructions,
        floorElementsRef.current,
        floorCssHeight
      )
      const needsScroll =
        hadActiveAnims || diff.addedRegularFloors.length > 0 || diff.removedRegularFloors.length > 0
      if (scrollEl && needsScroll) {
        applyScrollDelta(scrollEl, scrollEl.scrollTop, lastScrollTopRef.current)
      } else {
        syncScrollMetrics(scrollEl)
      }
    } else {
      if (diff.addedRegularFloors.length > 0) {
        ensureFloorsMounted(diff.addedRegularFloors.map((n) => `regular-${n}`))
      }
      const cancelEmpty = applyAnimatedFloorDiff(
        diff,
        active,
        floorCssHeight,
        performance.now(),
        floorElementsRef.current,
        contractingElementsRef.current,
        floorHandlesRef.current,
        pendingConstructions,
        { isAnimateActive: () => animateRef.current, onConstructionSettled }
      )
      if (cancelEmpty.size > 0) {
        setContractingFloors((current) => current.filter((f) => !cancelEmpty.has(f.floor)))
      }
      syncScrollMetrics(scrollEl)
      if (active.size > 0) {
        startRaf()
      }
    }

    if (diff.newlySeated.length > 0) {
      highlightActions.schedule(
        routeNewlySeatedMembers(diff, animate, pendingConstructions, floorHandlesRef.current)
      )
    }

    highlightActions.pruneDeparted(seatedMemberIdsInFloors(floors))
  }, [
    animate,
    applyScrollDelta,
    contractingElementsRef,
    ensureFloorsMounted,
    floorCssHeight,
    floorElementsRef,
    floorHandlesRef,
    floors,
    highlightActions,
    onConstructionSettled,
    scrollRef,
    startRaf,
    stopRaf,
    syncScrollMetrics
  ])

  useEffect(() => {
    const active = activeAnimsRef.current
    const pendingConstructions = pendingConstructionsRef.current
    return () => {
      stopRaf()
      for (const entry of pendingConstructions.values()) {
        entry.cancel()
      }
      active.clear()
    }
  }, [stopRaf])

  return { contractingFloors, constructingFloors, highlightedMemberIds }
}
