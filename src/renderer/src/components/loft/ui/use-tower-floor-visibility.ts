import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { TowerFloorView } from '../tower-view-contract'
import { floorStableKey } from './tower-floor-choreography'
import { TOWER_PREMOUNT_BUFFER_PX } from './tower-locate-geometry'
import {
  resolveTowerVerticalScrollRoot,
  useTowerVerticalScrollRoot,
  type TowerScrollRootKind
} from './tower-scroll-root'
import { useTowerDevicePixelRatio } from './use-tower-dpr'

const INITIAL_EAGER_FLOORS = 4
const INITIAL_STAGE_INNER_WIDTH = 792

function floorKeyFromElement(target: Element): string | null {
  if (!(target instanceof HTMLElement)) {
    return null
  }
  const kind = target.dataset.towerFloorKind
  const floorRaw = target.dataset.towerFloor
  if (kind === 'commander') {
    return 'commander'
  }
  const floorNum = Number(floorRaw)
  if (!Number.isFinite(floorNum)) {
    return null
  }
  return `regular-${floorNum}`
}

function addAdjacentUnseenKeys(
  base: ReadonlySet<string>,
  floorKeys: readonly string[],
  seenByObserver: ReadonlySet<string>
): ReadonlySet<string> {
  let next: Set<string> | null = null
  const eagerAll = floorKeys.length <= INITIAL_EAGER_FLOORS
  for (let i = 0; i < floorKeys.length; i += 1) {
    const key = floorKeys[i]
    if (seenByObserver.has(key) || base.has(key)) {
      continue
    }
    const prevKey = i > 0 ? floorKeys[i - 1] : null
    const nextKey = i + 1 < floorKeys.length ? floorKeys[i + 1] : null
    const adjacentActive =
      eagerAll || (prevKey !== null && base.has(prevKey)) || (nextKey !== null && base.has(nextKey))
    if (adjacentActive) {
      if (!next) {
        next = new Set(base)
      }
      next.add(key)
    }
  }
  return next ?? base
}

export function useTowerViewportSizing(
  scrollRef: React.RefObject<HTMLDivElement | null>,
  stageInnerRef?: React.RefObject<HTMLDivElement | null>
): {
  stageInnerWidth: number
  dpr: number
} {
  const [stageInnerWidth, setStageInnerWidth] = useState(INITIAL_STAGE_INNER_WIDTH)
  const dpr = useTowerDevicePixelRatio()

  useLayoutEffect(() => {
    const container = scrollRef.current
    if (!container) {
      return
    }
    const updateSize = (): void => {
      const width = container.clientWidth
      if (width <= 0) {
        return
      }
      const inner = stageInnerRef?.current
      let horizontalPadding = 0
      if (inner && typeof window.getComputedStyle === 'function') {
        const style = window.getComputedStyle(inner)
        horizontalPadding =
          (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
      }
      const nextInner = Math.max(0, width - horizontalPadding)
      setStageInnerWidth((prev) => (prev === nextInner ? prev : nextInner))
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(container)
    window.addEventListener('resize', updateSize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateSize)
    }
  }, [scrollRef, stageInnerRef])

  return { stageInnerWidth, dpr }
}

export function useTowerFloorVirtualization(
  scrollRef: React.RefObject<HTMLDivElement | null>,
  floorElementsRef: React.RefObject<Map<string, HTMLDivElement>>,
  floors: readonly TowerFloorView[],
  externalScrollRootKind?: TowerScrollRootKind
): {
  mountedFloors: ReadonlySet<string>
  visibleFloors: ReadonlySet<string>
  ensureFloorsMounted: (floorKeys: readonly string[], sync?: boolean) => void
  isFloorMounted: (floorKey: string) => boolean
} {
  // Stable floor keys ('commander' | 'regular-N') keep commander continuously mounted across floor count changes.
  const floorKeys = useMemo(() => floors.map(floorStableKey), [floors])
  const floorListKey = floorKeys.join(',')
  const detectedRootKind = useTowerVerticalScrollRoot(scrollRef)
  const scrollRootKind = externalScrollRootKind ?? detectedRootKind

  const [rawMountedFloors, setMountedFloors] = useState<ReadonlySet<string>>(
    () => new Set(floors.slice(0, INITIAL_EAGER_FLOORS).map(floorStableKey))
  )
  const [rawVisibleFloors, setVisibleFloors] = useState<ReadonlySet<string>>(
    () => new Set(floors.slice(0, INITIAL_EAGER_FLOORS).map(floorStableKey))
  )
  const [hasMountObservation, setHasMountObservation] = useState(false)
  const [hasVisibilityObservation, setHasVisibilityObservation] = useState(false)
  // Floors present at initial mount are already known; newly added floors stay unseen until IntersectionObserver reports.
  const [seenByObserver, setSeenByObserver] = useState<ReadonlySet<string>>(
    () => new Set(floors.map(floorStableKey))
  )
  const mountedFloorsRef = useRef<ReadonlySet<string>>(rawMountedFloors)

  const isFloorMounted = useCallback(
    (floorKey: string): boolean => mountedFloorsRef.current.has(floorKey),
    []
  )

  const ensureFloorsMounted = useCallback((keys: readonly string[], sync = false): void => {
    const missing = keys.filter((key) => !mountedFloorsRef.current.has(key))
    if (missing.length === 0) {
      return
    }
    const apply = (): void => {
      setMountedFloors((prev) => {
        let changed = false
        const next = new Set(prev)
        for (const key of missing) {
          if (!next.has(key)) {
            next.add(key)
            changed = true
          }
        }
        return changed ? next : prev
      })
    }
    if (sync) {
      flushSync(apply)
    } else {
      apply()
    }
  }, [])

  useEffect(() => {
    const root = resolveTowerVerticalScrollRoot(scrollRef.current, scrollRootKind)
    if (!root || typeof IntersectionObserver === 'undefined') {
      return
    }
    const liveKeys = new Set(floorListKey ? floorListKey.split(',') : [])
    const updateSet = (
      setter: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>,
      entries: IntersectionObserverEntry[],
      trackSeen: boolean
    ): void => {
      if (entries.length > 0) {
        if (trackSeen) {
          setHasMountObservation(true)
        } else {
          setHasVisibilityObservation(true)
        }
      }
      setter((prev) => {
        let changed = false
        const next = new Set(prev)
        for (const entry of entries) {
          const key = floorKeyFromElement(entry.target)
          if (!key) {
            continue
          }
          if (entry.isIntersecting && !next.has(key)) {
            next.add(key)
            changed = true
          } else if (
            !entry.isIntersecting &&
            next.has(key) &&
            (trackSeen || entry.boundingClientRect?.height !== 0)
          ) {
            next.delete(key)
            changed = true
          }
        }
        return changed ? next : prev
      })
      if (trackSeen) {
        setSeenByObserver((prev) => {
          let changed = false
          const next = new Set<string>()
          for (const key of prev) {
            if (liveKeys.has(key)) {
              next.add(key)
            } else {
              changed = true
            }
          }
          for (const entry of entries) {
            const key = floorKeyFromElement(entry.target)
            if (key && liveKeys.has(key) && !next.has(key)) {
              next.add(key)
              changed = true
            }
          }
          return changed ? next : prev
        })
      }
    }

    const mountObserver = new IntersectionObserver(
      (entries) => updateSet(setMountedFloors, entries, true),
      { root, rootMargin: `${TOWER_PREMOUNT_BUFFER_PX}px 0px`, threshold: 0 }
    )
    const visibilityObserver = new IntersectionObserver(
      (entries) => updateSet(setVisibleFloors, entries, false),
      { root, rootMargin: '0px', threshold: 0.05 }
    )

    for (const element of floorElementsRef.current.values()) {
      mountObserver.observe(element)
      visibilityObserver.observe(element)
    }
    return () => {
      mountObserver.disconnect()
      visibilityObserver.disconnect()
    }
  }, [floorElementsRef, floorListKey, scrollRef, scrollRootKind])

  const mountedFloors = useMemo<ReadonlySet<string>>(() => {
    const base =
      hasMountObservation || rawMountedFloors.size > 0 || floorListKey === ''
        ? rawMountedFloors
        : new Set(floorKeys.slice(0, INITIAL_EAGER_FLOORS))
    return addAdjacentUnseenKeys(base, floorKeys, seenByObserver)
  }, [floorKeys, floorListKey, hasMountObservation, rawMountedFloors, seenByObserver])

  useLayoutEffect(() => {
    mountedFloorsRef.current = mountedFloors
  }, [mountedFloors])

  const visibleFloors = useMemo<ReadonlySet<string>>(() => {
    const base =
      hasVisibilityObservation || rawVisibleFloors.size > 0 || floorListKey === ''
        ? rawVisibleFloors
        : new Set(floorKeys.slice(0, INITIAL_EAGER_FLOORS))
    return addAdjacentUnseenKeys(base, floorKeys, seenByObserver)
  }, [floorKeys, floorListKey, hasVisibilityObservation, rawVisibleFloors, seenByObserver])

  return { mountedFloors, visibleFloors, ensureFloorsMounted, isFloorMounted }
}
