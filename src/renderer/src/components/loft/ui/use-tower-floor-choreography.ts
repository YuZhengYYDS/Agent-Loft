// Ground-anchored rAF floor expansion (0 -> full), contraction (full -> 0), construction gating, and arrival highlights.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FloorSceneHandle } from '../scene/tower-scene-contract'
import type { TowerFloorView } from '../tower-view-contract'
import {
  computeNextTransitionState,
  diffTowerFloors,
  seatedMemberIdsInFloors,
  type NewlySeatedMember
} from './tower-floor-choreography'
import {
  applyAnimatedFloorDiff,
  routeNewlySeatedMembers,
  settlePausedExpandHeights,
  stepFloorAnimations,
  type FloorSlotAnimation,
  type PendingConstructionEntry
} from './tower-floor-motion'
import {
  resolveTowerVerticalScrollRoot,
  useScrollStageMetrics,
  type TowerScrollRootKind
} from './tower-scroll-root'
import type { TowerActiveLocateCallbacks } from './use-tower-active-locate'
import { useTowerArrivalHighlights } from './use-tower-arrival-highlights'

export type UseTowerFloorChoreographyOptions = {
  floors: readonly TowerFloorView[]
  animate: boolean
  floorCssHeight: number
  scrollRef: React.RefObject<HTMLDivElement | null>
  stackHostRef?: React.RefObject<HTMLDivElement | null>
  scrollRootKind?: TowerScrollRootKind
  floorElementsRef: React.RefObject<Map<string, HTMLDivElement>>
  contractingElementsRef: React.RefObject<Map<number, HTMLDivElement>>
  floorHandlesRef: React.RefObject<Map<number, FloorSceneHandle>>
  activeAnimsRef: React.RefObject<Map<number, FloorSlotAnimation>>
  ensureFloorsMounted: (floorKeys: readonly string[]) => void
  locateCallbacks: TowerActiveLocateCallbacks
}

export function useTowerFloorChoreography({
  floors,
  animate,
  floorCssHeight,
  scrollRef,
  stackHostRef,
  scrollRootKind = 'stage',
  floorElementsRef,
  contractingElementsRef,
  floorHandlesRef,
  activeAnimsRef,
  ensureFloorsMounted,
  locateCallbacks
}: UseTowerFloorChoreographyOptions): {
  contractingFloors: readonly TowerFloorView[]
  constructingFloors: ReadonlySet<number>
  highlightedMemberIds: ReadonlySet<string>
} {
  const animateRef = useRef(animate)
  const prevCommittedFloorsRef = useRef<readonly TowerFloorView[] | null>(null)
  const pendingConstructionsRef = useRef<Map<number, PendingConstructionEntry>>(new Map())
  const rafIdRef = useRef<number | null>(null)
  const scrollMetrics = useScrollStageMetrics(
    scrollRef,
    activeAnimsRef,
    locateCallbacks.onProgrammaticScroll,
    stackHostRef,
    scrollRootKind
  )

  const [trackedFloors, setTrackedFloors] = useState<readonly TowerFloorView[]>(floors)
  const [contractingFloors, setContractingFloors] = useState<readonly TowerFloorView[]>([])
  const [constructingFloors, setConstructingFloors] = useState<ReadonlySet<number>>(() => new Set())
  const { highlightedMemberIds, actions: highlightActions } = useTowerArrivalHighlights()

  // Keep removed regular floors mounted on the same commit and hide seat plates on newly constructing floors from frame 0.
  if (trackedFloors !== floors) {
    const diff = diffTowerFloors(trackedFloors, floors)
    setTrackedFloors(floors)
    if (animate) {
      const { nextContracting, nextConstructing } = computeNextTransitionState(
        trackedFloors,
        diff,
        contractingFloors,
        constructingFloors
      )
      if (nextContracting !== contractingFloors) {
        setContractingFloors(nextContracting)
      }
      if (nextConstructing !== constructingFloors) {
        setConstructingFloors(nextConstructing)
      }
    }
  }

  if (!animate && (contractingFloors.length > 0 || constructingFloors.size > 0)) {
    setContractingFloors([])
    setConstructingFloors(new Set())
  }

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
      const scrollEl = resolveTowerVerticalScrollRoot(scrollRef.current, scrollRootKind)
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
        scrollMetrics.applyScrollDelta(scrollEl, beforeScrollTop, beforeScrollTop)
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
      } else {
        scrollMetrics.setTransitionAnchorLock(null, false)
        locateCallbacks.onAnimationsSettled(undefined, true)
        scrollMetrics.syncScrollMetrics(scrollEl)
      }
    }
    rafIdRef.current = window.requestAnimationFrame(step)
  }, [
    activeAnimsRef,
    contractingElementsRef,
    floorElementsRef,
    floorHandlesRef,
    locateCallbacks,
    onConstructionSettled,
    scrollMetrics,
    scrollRef,
    scrollRootKind
  ])

  useLayoutEffect(() => {
    animateRef.current = animate
    const scrollEl = resolveTowerVerticalScrollRoot(scrollRef.current, scrollRootKind)
    const prevFloors = prevCommittedFloorsRef.current
    if (prevFloors === null) {
      prevCommittedFloorsRef.current = floors
      scrollMetrics.syncScrollMetrics(scrollEl)
      return
    }
    const diff = diffTowerFloors(prevFloors, floors)
    prevCommittedFloorsRef.current = floors
    const active = activeAnimsRef.current
    const pendingConstructions = pendingConstructionsRef.current
    const hadActiveAnims = active.size > 0
    const floorCountChanged =
      diff.addedRegularFloors.length > 0 || diff.removedRegularFloors.length > 0
    const preCommitTop = scrollEl ? scrollMetrics.getPreCommitScrollTop(scrollEl) : 0
    const needsTransitionScroll = hadActiveAnims || floorCountChanged
    if (scrollEl && needsTransitionScroll) {
      scrollMetrics.setTransitionAnchorLock(scrollEl, true)
    }

    if (!animate) {
      stopRaf()
      settlePausedExpandHeights(
        active,
        pendingConstructions,
        floorElementsRef.current,
        floorCssHeight
      )
      if (scrollEl && needsTransitionScroll) {
        scrollMetrics.applyScrollDelta(scrollEl, preCommitTop, preCommitTop, true)
      }
      scrollMetrics.setTransitionAnchorLock(null, false)
      // Align any surviving active locate right after snapping floors to final height (inside commit, sync=false).
      if (hadActiveAnims) {
        locateCallbacks.onAnimationsSettled(floors, false)
      } else {
        locateCallbacks.onClearPendingLocate()
      }
      scrollMetrics.syncScrollMetrics(scrollEl)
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
      if (scrollEl && needsTransitionScroll) {
        scrollMetrics.applyScrollDelta(
          scrollEl,
          preCommitTop,
          preCommitTop,
          scrollRootKind === 'body'
        )
      } else {
        scrollMetrics.syncScrollMetrics(scrollEl)
      }
      if (active.size > 0) {
        startRaf()
      } else {
        scrollMetrics.setTransitionAnchorLock(null, false)
      }
    }

    if (diff.newlySeated.length > 0) {
      highlightActions.schedule(
        routeNewlySeatedMembers(
          diff,
          animate,
          active,
          pendingConstructions,
          floorHandlesRef.current
        )
      )
    }
    highlightActions.pruneDeparted(seatedMemberIdsInFloors(floors))
  }, [
    activeAnimsRef,
    animate,
    contractingElementsRef,
    ensureFloorsMounted,
    floorCssHeight,
    floorElementsRef,
    floorHandlesRef,
    floors,
    highlightActions,
    locateCallbacks,
    onConstructionSettled,
    scrollMetrics,
    scrollRef,
    scrollRootKind,
    startRaf,
    stopRaf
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
  }, [activeAnimsRef, stopRaf])
  return { contractingFloors, constructingFloors, highlightedMemberIds }
}
