// Ground-anchored rAF floor expansion (0 -> full), contraction (full -> 0), and arrival-highlight controller.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FloorSceneHandle } from '../scene/tower-scene-contract'
import type { TowerFloorView } from '../tower-view-contract'
import {
  ARRIVAL_HIGHLIGHT_DURATION_MS,
  computeNextContractingFloors,
  diffTowerFloors,
  seatedMemberIdsInFloors
} from './tower-floor-choreography'
import {
  applyAnimatedFloorDiff,
  applyRelativeScrollDelta,
  pruneDepartedHighlightTimers,
  scheduleTrackedTimer,
  settlePausedExpandHeights,
  stepFloorAnimations,
  type FloorSlotAnimation
} from './tower-floor-motion'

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
  highlightedMemberIds: ReadonlySet<string>
} {
  const animateRef = useRef(animate)
  const ensureFloorsMountedRef = useRef(ensureFloorsMounted)
  const prevCommittedFloorsRef = useRef<readonly TowerFloorView[] | null>(null)
  const prevScrollHeightRef = useRef(0)
  const lastScrollTopRef = useRef(0)
  const activeAnimsRef = useRef<Map<number, FloorSlotAnimation>>(new Map())
  const rafIdRef = useRef<number | null>(null)
  const highlightTimersRef = useRef<Map<string, number>>(new Map())

  const [trackedFloors, setTrackedFloors] = useState<readonly TowerFloorView[]>(floors)
  const [contractingFloors, setContractingFloors] = useState<readonly TowerFloorView[]>([])
  const [highlightedMemberIds, setHighlightedMemberIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  // Keep removed regular floors mounted on the same render commit so canvas and scrollTop never drop transiently.
  if (trackedFloors !== floors) {
    const prev = trackedFloors
    const diff = diffTowerFloors(prev, floors)
    setTrackedFloors(floors)
    if (animate) {
      const nextContracting = computeNextContractingFloors(prev, diff, contractingFloors)
      if (nextContracting !== contractingFloors) {
        setContractingFloors(nextContracting)
      }
    }
    if (diff.newlySeated.length > 0) {
      setHighlightedMemberIds(
        (current) => new Set([...current, ...diff.newlySeated.map((entry) => entry.memberId)])
      )
    }
  }

  if (!animate && contractingFloors.length > 0) {
    setContractingFloors([])
  }

  const syncScrollMetrics = useCallback((scrollEl: HTMLDivElement | null): void => {
    if (!scrollEl) {
      return
    }
    prevScrollHeightRef.current = scrollEl.scrollHeight
    lastScrollTopRef.current = scrollEl.scrollTop
  }, [])

  const stopRaf = useCallback((): void => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = null
    }
  }, [])

  const startRaf = useCallback((): void => {
    if (rafIdRef.current !== null || activeAnimsRef.current.size === 0) {
      return
    }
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
        contractingElementsRef.current
      )
      if (scrollEl) {
        const synced = applyRelativeScrollDelta(
          scrollEl,
          prevScrollHeightRef.current,
          beforeScrollTop,
          beforeScrollTop
        )
        prevScrollHeightRef.current = synced.nextScrollHeight
        lastScrollTopRef.current = synced.nextScrollTop
      }
      const finishedContracts = new Set<number>()
      for (const anim of completed) {
        active.delete(anim.floorNum)
        if (anim.kind === 'expand') {
          const handle = floorHandlesRef.current.get(anim.floorNum)
          if (handle && animateRef.current) {
            void handle.playConstruction().then(() => {
              for (const entry of anim.arriving) {
                void handle.playArrival(entry.seat)
              }
            })
          }
        } else {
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
  }, [contractingElementsRef, floorElementsRef, floorHandlesRef, scrollRef])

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
    ensureFloorsMountedRef.current = ensureFloorsMounted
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
    const hadActiveAnims = active.size > 0

    if (!animate) {
      stopRaf()
      settlePausedExpandHeights(active, floorElementsRef.current, floorCssHeight)
      if (
        scrollEl &&
        (hadActiveAnims ||
          diff.addedRegularFloors.length > 0 ||
          diff.removedRegularFloors.length > 0)
      ) {
        const synced = applyRelativeScrollDelta(
          scrollEl,
          prevScrollHeightRef.current,
          scrollEl.scrollTop,
          lastScrollTopRef.current
        )
        prevScrollHeightRef.current = synced.nextScrollHeight
        lastScrollTopRef.current = synced.nextScrollTop
      } else {
        syncScrollMetrics(scrollEl)
      }
    } else {
      if (diff.addedRegularFloors.length > 0) {
        ensureFloorsMountedRef.current(diff.addedRegularFloors.map((n) => `regular-${n}`))
      }
      const cancelEmpty = applyAnimatedFloorDiff(
        diff,
        active,
        floorCssHeight,
        performance.now(),
        floorElementsRef.current,
        contractingElementsRef.current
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
      const addedSet = new Set(diff.addedRegularFloors)
      if (animate) {
        for (const entry of diff.newlySeated) {
          if (!addedSet.has(entry.floor)) {
            void floorHandlesRef.current.get(entry.floor)?.playArrival(entry.seat)
          }
        }
      }
      for (const entry of diff.newlySeated) {
        const id = entry.memberId
        scheduleTrackedTimer(highlightTimersRef.current, id, ARRIVAL_HIGHLIGHT_DURATION_MS, () => {
          setHighlightedMemberIds((current) => {
            if (!current.has(id)) {
              return current
            }
            const next = new Set(current)
            next.delete(id)
            return next
          })
        })
      }
    }

    if (highlightTimersRef.current.size > 0) {
      const departed = pruneDepartedHighlightTimers(
        highlightTimersRef.current,
        seatedMemberIdsInFloors(floors)
      )
      if (departed.length > 0) {
        setHighlightedMemberIds((current) => {
          const next = new Set(current)
          for (const id of departed) {
            next.delete(id)
          }
          return next
        })
      }
    }
  }, [
    animate,
    contractingElementsRef,
    ensureFloorsMounted,
    floorCssHeight,
    floorElementsRef,
    floorHandlesRef,
    floors,
    scrollRef,
    startRaf,
    stopRaf,
    syncScrollMetrics
  ])

  useEffect(() => {
    const active = activeAnimsRef.current
    const highlightTimers = highlightTimersRef.current
    return () => {
      stopRaf()
      active.clear()
      for (const timer of highlightTimers.values()) {
        window.clearTimeout(timer)
      }
      highlightTimers.clear()
    }
  }, [stopRaf])

  return { contractingFloors, highlightedMemberIds }
}
