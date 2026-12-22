import { useEffect, useState } from 'react'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'

const KEPT_EVENTS = 50

/** Real collaboration events seen while the office is open, newest first. */
export function useTowerCollabLog(bridge: TowerBridge | null): readonly TowerCollabEvent[] {
  const [events, setEvents] = useState<readonly TowerCollabEvent[]>([])
  useEffect(() => {
    if (!bridge) {
      return undefined
    }
    return bridge.onCollabEvent((event) =>
      setEvents((seen) =>
        seen.some((e) => e.id === event.id) ? seen : [event, ...seen].slice(0, KEPT_EVENTS)
      )
    )
  }, [bridge])
  return events
}
