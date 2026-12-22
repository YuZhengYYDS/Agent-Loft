// Persistent floor expansion, contraction, and arrival-highlight state machine that converges across rapid view updates and pause toggles.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FloorSceneHandle } from '../scene/tower-scene-contract'
import type { TowerFloorView } from '../tower-view-contract'
import {
  ARRIVAL_HIGHLIGHT_DURATION_MS,
  diffTowerFloors,
  FLOOR_EXPANSION_DURATION_MS
} from './tower-floor-choreography'

type RafPair = { raf1: number; raf2: number }

function scheduleTrackedTimer<K>(
  registry: Map<K, number>,
  key: K,
  delayMs: number,
  onFire: () => void
): void {
  const existing = registry.get(key)
  if (existing !== undefined) {
    window.clearTimeout(existing)
  }
  const timer = window.setTimeout(() => {
    registry.delete(key)
    onFire()
  }, delayMs)
  registry.set(key, timer)
}

function seatedMemberIdsInFloors(floors: readonly TowerFloorView[]): Set<string> {
  const ids = new Set<string>()
  for (const floor of floors) {
    if (floor.kind === 'commander') {
      if (floor.commander) {
        ids.add(floor.commander.memberId)
      }
    } else {
      for (const member of floor.seats) {
        if (member) {
          ids.add(member.memberId)
        }
      }
    }
  }
  return ids
}

export type UseTowerFloorChoreographyOptions = {
  floors: readonly TowerFloorView[]
  animate: boolean
  floorCssHeight: number
  scrollRef: React.RefObject<HTMLDivElement | null>
  floorHandlesRef: React.RefObject<Map<number, FloorSceneHandle>>
  ensureFloorsMounted: (floors: readonly number[]) => void
}

export function useTowerFloorChoreography({
  floors,
  animate,
  floorCssHeight,
  scrollRef,
  floorHandlesRef,
  ensureFloorsMounted
}: UseTowerFloorChoreographyOptions): {
  expandingFloors: ReadonlySet<number>
  contractingFloors: readonly TowerFloorView[]
  highlightedMemberIds: ReadonlySet<string>
} {
  const prevFloorsRef = useRef<readonly TowerFloorView[]>(floors)
  const animateRef = useRef(animate)
  animateRef.current = animate
  const floorCssHeightRef = useRef(floorCssHeight)
  floorCssHeightRef.current = floorCssHeight
  const ensureFloorsMountedRef = useRef(ensureFloorsMounted)
  ensureFloorsMountedRef.current = ensureFloorsMounted

  // Persistent timer/rAF registries decoupled from view re-renders; only cancelled on unmount or explicit floor supersession.
  const expansionRafsRef = useRef<Map<number, RafPair>>(new Map())
  const contractionTimersRef = useRef<Map<number, number>>(new Map())
  const highlightTimersRef = useRef<Map<string, number>>(new Map())

  const [expandingFloors, setExpandingFloors] = useState<ReadonlySet<number>>(() => new Set())
  const [contractingFloors, setContractingFloors] = useState<readonly TowerFloorView[]>([])
  const [highlightedMemberIds, setHighlightedMemberIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  // Pause / reduced-motion immediately settles every in-flight expansion and contraction to its final state.
  useLayoutEffect(() => {
    if (animate) {
      return
    }
    for (const pair of expansionRafsRef.current.values()) {
      if (pair.raf1) {
        window.cancelAnimationFrame(pair.raf1)
      }
      if (pair.raf2) {
        window.cancelAnimationFrame(pair.raf2)
      }
    }
    expansionRafsRef.current.clear()
    for (const timer of contractionTimersRef.current.values()) {
      window.clearTimeout(timer)
    }
    contractionTimersRef.current.clear()
    setExpandingFloors((current) => (current.size === 0 ? current : new Set()))
    setContractingFloors((current) => (current.length === 0 ? current : []))
  }, [animate])

  useLayoutEffect(() => {
    const prev = prevFloorsRef.current
    prevFloorsRef.current = floors
    if (prev === floors) {
      return
    }
    const diff = diffTowerFloors(prev, floors)

    if (diff.removedRegularFloors.length > 0) {
      const removedSnapshots: TowerFloorView[] = []
      const cancelledExpanding: number[] = []
      for (const floorNum of diff.removedRegularFloors) {
        const pendingRaf = expansionRafsRef.current.get(floorNum)
        if (pendingRaf) {
          if (pendingRaf.raf1) {
            window.cancelAnimationFrame(pendingRaf.raf1)
          }
          if (pendingRaf.raf2) {
            window.cancelAnimationFrame(pendingRaf.raf2)
          }
          expansionRafsRef.current.delete(floorNum)
          cancelledExpanding.push(floorNum)
          continue
        }
        if (animateRef.current) {
          const snapshot = prev.find((f) => f.kind === 'regular' && f.floor === floorNum)
          if (snapshot) {
            removedSnapshots.push(snapshot)
          }
        }
      }
      if (cancelledExpanding.length > 0) {
        setExpandingFloors((current) => {
          const next = new Set(current)
          for (const floorNum of cancelledExpanding) {
            next.delete(floorNum)
          }
          return next
        })
      }
      if (removedSnapshots.length > 0) {
        setContractingFloors((current) => {
          const removedSet = new Set(removedSnapshots.map((f) => f.floor))
          return [...current.filter((f) => !removedSet.has(f.floor)), ...removedSnapshots]
        })
        for (const snapshot of removedSnapshots) {
          const floorNum = snapshot.floor
          scheduleTrackedTimer(
            contractionTimersRef.current,
            floorNum,
            FLOOR_EXPANSION_DURATION_MS,
            () => {
              setContractingFloors((current) => current.filter((f) => f.floor !== floorNum))
            }
          )
        }
      }
    }

    if (diff.addedRegularFloors.length > 0) {
      ensureFloorsMountedRef.current(diff.addedRegularFloors)
      const readdedSet = new Set(diff.addedRegularFloors)
      let clearedContracting = false
      for (const floorNum of diff.addedRegularFloors) {
        const existingContract = contractionTimersRef.current.get(floorNum)
        if (existingContract !== undefined) {
          window.clearTimeout(existingContract)
          contractionTimersRef.current.delete(floorNum)
          clearedContracting = true
        }
      }
      if (clearedContracting) {
        setContractingFloors((current) => current.filter((f) => !readdedSet.has(f.floor)))
      }

      if (animateRef.current) {
        const scroller = scrollRef.current
        if (scroller && scroller.scrollTop > 0) {
          scroller.scrollTop += diff.addedRegularFloors.length * floorCssHeightRef.current
        }
        setExpandingFloors((current) => new Set([...current, ...diff.addedRegularFloors]))
        for (const floorNum of diff.addedRegularFloors) {
          const existing = expansionRafsRef.current.get(floorNum)
          if (existing) {
            if (existing.raf1) {
              window.cancelAnimationFrame(existing.raf1)
            }
            if (existing.raf2) {
              window.cancelAnimationFrame(existing.raf2)
            }
          }
          const arriving = diff.newlySeated.filter((entry) => entry.floor === floorNum)
          const pair: RafPair = { raf1: 0, raf2: 0 }
          pair.raf1 = window.requestAnimationFrame(() => {
            pair.raf2 = window.requestAnimationFrame(() => {
              expansionRafsRef.current.delete(floorNum)
              setExpandingFloors((current) => {
                if (!current.has(floorNum)) {
                  return current
                }
                const next = new Set(current)
                next.delete(floorNum)
                return next
              })
              if (!animateRef.current) {
                return
              }
              const handle = floorHandlesRef.current.get(floorNum)
              if (handle) {
                void handle.playConstruction().then(() => {
                  for (const entry of arriving) {
                    void handle.playArrival(entry.seat)
                  }
                })
              }
            })
          })
          expansionRafsRef.current.set(floorNum, pair)
        }
      }
    }

    if (diff.newlySeated.length > 0) {
      const addedSet = new Set(diff.addedRegularFloors)
      if (animateRef.current) {
        for (const entry of diff.newlySeated) {
          if (!addedSet.has(entry.floor)) {
            void floorHandlesRef.current.get(entry.floor)?.playArrival(entry.seat)
          }
        }
      }
      const ids = diff.newlySeated.map((entry) => entry.memberId)
      setHighlightedMemberIds((current) => new Set([...current, ...ids]))
      for (const id of ids) {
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

    // Clear highlight timers for members who left the tower (e.g. mid-flight contraction).
    if (highlightTimersRef.current.size > 0) {
      const present = seatedMemberIdsInFloors(floors)
      const departed: string[] = []
      for (const [id, timer] of highlightTimersRef.current) {
        if (!present.has(id)) {
          window.clearTimeout(timer)
          highlightTimersRef.current.delete(id)
          departed.push(id)
        }
      }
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
  }, [floorHandlesRef, floors, scrollRef])

  useEffect(() => {
    const expansionRafs = expansionRafsRef.current
    const contractionTimers = contractionTimersRef.current
    const highlightTimers = highlightTimersRef.current
    return () => {
      for (const pair of expansionRafs.values()) {
        if (pair.raf1) {
          window.cancelAnimationFrame(pair.raf1)
        }
        if (pair.raf2) {
          window.cancelAnimationFrame(pair.raf2)
        }
      }
      expansionRafs.clear()
      for (const timer of contractionTimers.values()) {
        window.clearTimeout(timer)
      }
      contractionTimers.clear()
      for (const timer of highlightTimers.values()) {
        window.clearTimeout(timer)
      }
      highlightTimers.clear()
    }
  }, [])

  return { expandingFloors, contractingFloors, highlightedMemberIds }
}
