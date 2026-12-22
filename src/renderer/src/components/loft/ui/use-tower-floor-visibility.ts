import { useCallback, useEffect, useMemo, useState } from 'react'
import type { TowerFloorView } from '../tower-view-contract'

const INITIAL_EAGER_FLOORS = 4

export function useTowerViewportSizing(scrollRef: React.RefObject<HTMLDivElement | null>): {
  containerWidth: number
  dpr: number
} {
  const [containerWidth, setContainerWidth] = useState(820)
  const [dpr, setDpr] = useState(() =>
    typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  )

  useEffect(() => {
    const container = scrollRef.current
    if (!container) {
      return
    }
    const updateSize = (): void => {
      const width = container.clientWidth
      if (width > 0) {
        setContainerWidth(width)
      }
      setDpr(window.devicePixelRatio || 1)
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(container)
    window.addEventListener('resize', updateSize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateSize)
    }
  }, [scrollRef])

  return { containerWidth, dpr }
}

export function useTowerFloorVirtualization(
  scrollRef: React.RefObject<HTMLDivElement | null>,
  floorElementsRef: React.RefObject<Map<number, HTMLDivElement>>,
  floors: readonly TowerFloorView[]
): {
  mountedFloors: ReadonlySet<number>
  visibleFloors: ReadonlySet<number>
  ensureFloorsMounted: (floorNumbers: readonly number[]) => void
} {
  // Structural key of floor numbers only; member status updates never reset observers or re-mount off-screen floors.
  const floorListKey = floors.map((floor) => floor.floor).join(',')

  const [rawMountedFloors, setMountedFloors] = useState<ReadonlySet<number>>(
    () => new Set(floors.slice(0, INITIAL_EAGER_FLOORS).map((floor) => floor.floor))
  )
  const [rawVisibleFloors, setVisibleFloors] = useState<ReadonlySet<number>>(
    () => new Set(floors.slice(0, INITIAL_EAGER_FLOORS).map((floor) => floor.floor))
  )

  const ensureFloorsMounted = useCallback((floorNumbers: readonly number[]): void => {
    setMountedFloors((prev) => {
      let changed = false
      const next = new Set(prev)
      for (const floorNum of floorNumbers) {
        if (!next.has(floorNum)) {
          next.add(floorNum)
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [])

  useEffect(() => {
    const root = scrollRef.current
    if (!root || typeof IntersectionObserver === 'undefined') {
      return
    }
    const updateSet = (
      setter: React.Dispatch<React.SetStateAction<ReadonlySet<number>>>,
      entries: IntersectionObserverEntry[]
    ): void => {
      setter((prev) => {
        let changed = false
        const next = new Set(prev)
        for (const entry of entries) {
          const floorNum = Number((entry.target as HTMLElement).dataset.towerFloor)
          if (!Number.isFinite(floorNum)) {
            continue
          }
          if (entry.isIntersecting && !next.has(floorNum)) {
            next.add(floorNum)
            changed = true
          } else if (!entry.isIntersecting && next.has(floorNum)) {
            next.delete(floorNum)
            changed = true
          }
        }
        return changed ? next : prev
      })
    }

    const mountObserver = new IntersectionObserver(
      (entries) => updateSet(setMountedFloors, entries),
      { root, rootMargin: '420px 0px', threshold: 0 }
    )
    const visibilityObserver = new IntersectionObserver(
      (entries) => updateSet(setVisibleFloors, entries),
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
  }, [floorElementsRef, floorListKey, scrollRef])

  // Seed initial top floors only when transitioning from an empty office before observers report.
  const mountedFloors = useMemo<ReadonlySet<number>>(() => {
    if (rawMountedFloors.size > 0 || floorListKey === '') {
      return rawMountedFloors
    }
    return new Set(
      floorListKey
        .split(',')
        .slice(0, INITIAL_EAGER_FLOORS)
        .map((token) => Number(token))
    )
  }, [floorListKey, rawMountedFloors])

  const visibleFloors = useMemo<ReadonlySet<number>>(() => {
    if (rawVisibleFloors.size > 0 || floorListKey === '') {
      return rawVisibleFloors
    }
    return new Set(
      floorListKey
        .split(',')
        .slice(0, INITIAL_EAGER_FLOORS)
        .map((token) => Number(token))
    )
  }, [floorListKey, rawVisibleFloors])

  return { mountedFloors, visibleFloors, ensureFloorsMounted }
}
