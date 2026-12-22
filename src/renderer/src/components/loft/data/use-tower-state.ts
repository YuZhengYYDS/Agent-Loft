import { useEffect, useState } from 'react'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerState } from '../../../../../shared/tower/tower-state-contract'

/** The office's state as the main process holds it; null until read, and always null without a bridge. */
export function useTowerState(bridge: TowerBridge | null): TowerState | null {
  const [state, setState] = useState<TowerState | null>(null)
  useEffect(() => {
    if (!bridge) {
      setState(null)
      return undefined
    }
    let live = true
    // A broadcast that lands before the first read is newer than the read.
    const stop = bridge.onChanged((next) => live && setState(next))
    void bridge
      .getState()
      .then((first) => live && setState((current) => current ?? first))
      .catch(() => {})
    return () => {
      live = false
      stop()
    }
  }, [bridge])
  return state
}
