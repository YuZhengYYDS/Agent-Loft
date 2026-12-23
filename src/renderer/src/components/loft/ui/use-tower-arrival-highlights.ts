// Manages 2-second arrival highlights for newly seated members, ensuring every highlight has an expiry timer.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ARRIVAL_HIGHLIGHT_DURATION_MS, type NewlySeatedMember } from './tower-floor-choreography'

export type TowerArrivalHighlightActions = {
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
    for (const [id, timer] of timersRef.current) {
      if (!presentIds.has(id)) {
        window.clearTimeout(timer)
        timersRef.current.delete(id)
      }
    }
    setHighlightedMemberIds((current) => {
      if (current.size === 0) {
        return current
      }
      let changed = false
      const next = new Set<string>()
      for (const id of current) {
        if (presentIds.has(id)) {
          next.add(id)
        } else {
          changed = true
        }
      }
      return changed ? next : current
    })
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
      schedule: scheduleMemberHighlights,
      pruneDeparted: pruneDepartedHighlights
    }),
    [pruneDepartedHighlights, scheduleMemberHighlights]
  )

  return { highlightedMemberIds, actions }
}
