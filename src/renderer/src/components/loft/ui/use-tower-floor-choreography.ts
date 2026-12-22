// Persistent monotonic floor expansion (0 -> full), contraction (full -> 0), and arrival-highlight state machine.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FloorSceneHandle } from '../scene/tower-scene-contract'
import type { TowerFloorView } from '../tower-view-contract'
import {
  ARRIVAL_HIGHLIGHT_DURATION_MS,
  computeNextChoreographySets,
  diffTowerFloors,
  FLOOR_EXPANSION_DURATION_MS,
  seatedMemberIdsInFloors,
  type ContractingFloorEntry,
  type TowerFloorDiff
} from './tower-floor-choreography'

type RafPair = { raf1: number; raf2: number }

function cancelRafPair(pair: RafPair | undefined): void {
  if (!pair) {
    return
  }
  if (pair.raf1) {
    window.cancelAnimationFrame(pair.raf1)
  }
  if (pair.raf2) {
    window.cancelAnimationFrame(pair.raf2)
  }
}

function scheduleDoubleRaf(
  registry: Map<number, RafPair>,
  key: number,
  onSecondFrame: () => void
): void {
  cancelRafPair(registry.get(key))
  const pair: RafPair = { raf1: 0, raf2: 0 }
  pair.raf1 = window.requestAnimationFrame(() => {
    pair.raf2 = window.requestAnimationFrame(() => {
      registry.delete(key)
      onSecondFrame()
    })
  })
  registry.set(key, pair)
}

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
  contractingFloors: readonly ContractingFloorEntry[]
  highlightedMemberIds: ReadonlySet<string>
} {
  const animateRef = useRef(animate)
  animateRef.current = animate
  const floorCssHeightRef = useRef(floorCssHeight)
  floorCssHeightRef.current = floorCssHeight
  const ensureFloorsMountedRef = useRef(ensureFloorsMounted)
  ensureFloorsMountedRef.current = ensureFloorsMounted

  const expansionRafsRef = useRef<Map<number, RafPair>>(new Map())
  const contractionRafsRef = useRef<Map<number, RafPair>>(new Map())
  const contractionTimersRef = useRef<Map<number, number>>(new Map())
  const highlightTimersRef = useRef<Map<string, number>>(new Map())
  const pendingDiffsRef = useRef<TowerFloorDiff[]>([])

  const [trackedFloors, setTrackedFloors] = useState<readonly TowerFloorView[]>(floors)
  const [expandingFloors, setExpandingFloors] = useState<ReadonlySet<number>>(() => new Set())
  const [contractingFloors, setContractingFloors] = useState<readonly ContractingFloorEntry[]>([])
  const [highlightedMemberIds, setHighlightedMemberIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  // Synchronously derive frame-0 collapsed/held states before DOM commit so heights stay strictly monotonic.
  if (trackedFloors !== floors) {
    const prev = trackedFloors
    const diff = diffTowerFloors(prev, floors)
    setTrackedFloors(floors)
    pendingDiffsRef.current.push(diff)

    if (animate) {
      const { nextExpanding, nextContracting } = computeNextChoreographySets(
        prev,
        diff,
        expandingFloors,
        contractingFloors
      )
      if (nextExpanding !== expandingFloors) {
        setExpandingFloors(nextExpanding)
      }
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

  if (!animate && (expandingFloors.size > 0 || contractingFloors.length > 0)) {
    setExpandingFloors(new Set())
    setContractingFloors([])
  }

  useLayoutEffect(() => {
    if (animate) {
      return
    }
    for (const pair of expansionRafsRef.current.values()) {
      cancelRafPair(pair)
    }
    expansionRafsRef.current.clear()
    for (const pair of contractionRafsRef.current.values()) {
      cancelRafPair(pair)
    }
    contractionRafsRef.current.clear()
    for (const timer of contractionTimersRef.current.values()) {
      window.clearTimeout(timer)
    }
    contractionTimersRef.current.clear()
  }, [animate])

  useLayoutEffect(() => {
    const diffs = pendingDiffsRef.current
    if (diffs.length === 0) {
      return
    }
    pendingDiffsRef.current = []

    for (const diff of diffs) {
      for (const floorNum of diff.removedRegularFloors) {
        if (expansionRafsRef.current.has(floorNum)) {
          cancelRafPair(expansionRafsRef.current.get(floorNum))
          expansionRafsRef.current.delete(floorNum)
          continue
        }
        if (animateRef.current) {
          scheduleDoubleRaf(contractionRafsRef.current, floorNum, () => {
            if (!animateRef.current) {
              return
            }
            setContractingFloors((current) =>
              current.map((entry) =>
                entry.floor.floor === floorNum ? { ...entry, phase: 'collapse' } : entry
              )
            )
            scheduleTrackedTimer(
              contractionTimersRef.current,
              floorNum,
              FLOOR_EXPANSION_DURATION_MS,
              () => {
                setContractingFloors((current) =>
                  current.filter((entry) => entry.floor.floor !== floorNum)
                )
              }
            )
          })
        }
      }

      if (diff.addedRegularFloors.length > 0) {
        ensureFloorsMountedRef.current(diff.addedRegularFloors)
        for (const floorNum of diff.addedRegularFloors) {
          cancelRafPair(contractionRafsRef.current.get(floorNum))
          contractionRafsRef.current.delete(floorNum)
          const existingContract = contractionTimersRef.current.get(floorNum)
          if (existingContract !== undefined) {
            window.clearTimeout(existingContract)
            contractionTimersRef.current.delete(floorNum)
          }
        }
        if (animateRef.current) {
          const scroller = scrollRef.current
          if (scroller && scroller.scrollTop > 0) {
            scroller.scrollTop += diff.addedRegularFloors.length * floorCssHeightRef.current
          }
          for (const floorNum of diff.addedRegularFloors) {
            const arriving = diff.newlySeated.filter((entry) => entry.floor === floorNum)
            scheduleDoubleRaf(expansionRafsRef.current, floorNum, () => {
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
        for (const entry of diff.newlySeated) {
          const id = entry.memberId
          scheduleTrackedTimer(
            highlightTimersRef.current,
            id,
            ARRIVAL_HIGHLIGHT_DURATION_MS,
            () => {
              setHighlightedMemberIds((current) => {
                if (!current.has(id)) {
                  return current
                }
                const next = new Set(current)
                next.delete(id)
                return next
              })
            }
          )
        }
      }
    }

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
    const contractionRafs = contractionRafsRef.current
    const contractionTimers = contractionTimersRef.current
    const highlightTimers = highlightTimersRef.current
    return () => {
      for (const pair of expansionRafs.values()) {
        cancelRafPair(pair)
      }
      expansionRafs.clear()
      for (const pair of contractionRafs.values()) {
        cancelRafPair(pair)
      }
      contractionRafs.clear()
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
