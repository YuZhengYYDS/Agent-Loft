import { useEffect, useState } from 'react'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import { isTowerState } from './tower-intent-result'
import type { TowerState } from '../../../../../shared/tower/tower-state-contract'

/** The newer of two states by revision; a tie keeps the one in hand. */
export function newerTowerState(current: TowerState | null, next: TowerState): TowerState {
  return current && next.revision <= current.revision ? current : next
}

/** The office's state as the main process holds it; null until read, and always null without a bridge. */
export function useTowerState(bridge: TowerBridge | null): TowerState | null {
  const [state, setState] = useState<TowerState | null>(null)
  useEffect(() => {
    // A state of another bridge says nothing about this one's revisions.
    setState(null)
    if (!bridge) {
      return undefined
    }
    let live = true
    const stop = bridge.onChanged(
      (next) => live && isTowerState(next) && setState((cur) => newerTowerState(cur, next))
    )
    void Promise.resolve(bridge.getState())
      .then(
        (first) => live && isTowerState(first) && setState((cur) => newerTowerState(cur, first))
      )
      .catch(() => {})
    return () => {
      live = false
      stop()
    }
  }, [bridge])
  return state
}
