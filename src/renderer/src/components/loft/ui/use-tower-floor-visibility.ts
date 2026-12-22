import { useEffect, useState } from 'react'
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
  const [mountedFloors, setMountedFloors] = useState<ReadonlySet<number>>(
    () => new Set(floors.slice(0, INITIAL_EAGER_FLOORS).map((floor) => floor.floor))
  )
  const [visibleFloors, setVisibleFloors] = useState<ReadonlySet<number>>(
    () => new Set(floors.slice(0, INITIAL_EAGER_FLOORS).map((floor) => floor.floor))
  )

  const ensureFloorsMounted = (floorNumbers: readonly number[]): void => {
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
  }

  useEffect(() => {
    setMountedFloors((prev) => {
      const next = new Set(prev)
      for (const floor of floors.slice(0, INITIAL_EAGER_FLOORS)) {
        next.add(floor.floor)
      }
      return next
    })
  }, [floors])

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
  }, [floorElementsRef, floors, scrollRef])

  return { mountedFloors, visibleFloors, ensureFloorsMounted }
}
