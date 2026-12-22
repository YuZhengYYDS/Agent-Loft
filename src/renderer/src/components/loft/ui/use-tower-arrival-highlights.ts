// Manages 2-second arrival highlights for newly seated members, starting on appearance and pruning departures.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ARRIVAL_HIGHLIGHT_DURATION_MS, type NewlySeatedMember } from './tower-floor-choreography'

export type TowerArrivalHighlightActions = {
  addImmediate: (members: readonly NewlySeatedMember[]) => void
  schedule: (members: readonly NewlySeatedMember[]) => void
  pruneDeparted: (presentIds: ReadonlySet<string>) => void
}

export function useTowerArrivalHighlights(): {
  highlightedMemberIds: ReadonlySet<string>
  actions: TowerArrivalHighlightActions
} {
  const timersRef = useRef<Map<string, number>>(new Map())
  const [highlightedMemberIds, setHighlightedMemberIds] = useState<ReadonlySet<string>>(
    () => new Set()
  )

  const addImmediateHighlights = useCallback((members: readonly NewlySeatedMember[]): void => {
    if (members.length === 0) {
      return
    }
    setHighlightedMemberIds(
      (current) => new Set([...current, ...members.map((entry) => entry.memberId)])
    )
  }, [])

  const scheduleMemberHighlights = useCallback((members: readonly NewlySeatedMember[]): void => {
    if (members.length === 0) {
      return
    }
    setHighlightedMemberIds(
      (current) => new Set([...current, ...members.map((entry) => entry.memberId)])
    )
    for (const entry of members) {
      const id = entry.memberId
      const existing = timersRef.current.get(id)
      if (existing !== undefined) {
        window.clearTimeout(existing)
      }
      const timer = window.setTimeout(() => {
        timersRef.current.delete(id)
        setHighlightedMemberIds((current) => {
          if (!current.has(id)) {
            return current
          }
          const next = new Set(current)
          next.delete(id)
          return next
        })
      }, ARRIVAL_HIGHLIGHT_DURATION_MS)
      timersRef.current.set(id, timer)
    }
  }, [])

  const pruneDepartedHighlights = useCallback((presentIds: ReadonlySet<string>): void => {
    if (timersRef.current.size === 0) {
      return
    }
    const departed: string[] = []
    for (const [id, timer] of timersRef.current) {
      if (!presentIds.has(id)) {
        window.clearTimeout(timer)
        timersRef.current.delete(id)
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
  }, [])

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer)
      }
      timers.clear()
    }
  }, [])

  const actions = useMemo<TowerArrivalHighlightActions>(
    () => ({
      addImmediate: addImmediateHighlights,
      schedule: scheduleMemberHighlights,
      pruneDeparted: pruneDepartedHighlights
    }),
    [addImmediateHighlights, pruneDepartedHighlights, scheduleMemberHighlights]
  )

  return { highlightedMemberIds, actions }
}
