import { useCallback, useEffect, useState } from 'react'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import { isTowerState } from './tower-intent-result'
import type { TowerState } from '../../../../../shared/tower/tower-state-contract'

/** Why the office cannot load: no tower service in this client, or its state could not be read. */
export type TowerStateError = 'unsupported' | 'unreadable'

/** How long one read may take before it counts as failed. */
export const TOWER_STATE_READ_TIMEOUT_MS = 5_000
/** The wait before each retry; a round is the first read and one retry per entry. */
export const TOWER_STATE_RETRY_DELAYS_MS: readonly number[] = [1_000, 2_000, 4_000]

/** The newer of two states by revision; a tie keeps the one in hand. */
export function newerTowerState(current: TowerState | null, next: TowerState): TowerState {
  return current && next.revision <= current.revision ? current : next
}

/**
 * One round of reading the state: a read that fails or does not answer in time is retried after each delay,
 * then the round ends unreadable. An answer of `undefined` is a client without the service. Returns the stop.
 */
export function readTowerStateWithRetries(
  bridge: Pick<TowerBridge, 'getState'>,
  done: (result: TowerState | TowerStateError) => void
): () => void {
  let live = true
  let timer: ReturnType<typeof setTimeout> | undefined
  const finish = (result: TowerState | TowerStateError): void => {
    if (live) {
      live = false
      clearTimeout(timer)
      done(result)
    }
  }
  const attempt = (retriesUsed: number): void => {
    let failed = false
    const fail = (): void => {
      if (!live || failed) {
        return
      }
      failed = true
      clearTimeout(timer)
      if (retriesUsed >= TOWER_STATE_RETRY_DELAYS_MS.length) {
        finish('unreadable')
        return
      }
      timer = setTimeout(() => attempt(retriesUsed + 1), TOWER_STATE_RETRY_DELAYS_MS[retriesUsed])
    }
    timer = setTimeout(fail, TOWER_STATE_READ_TIMEOUT_MS)
    // A late answer to a read that timed out still ends the round.
    new Promise<unknown>((resolve) => resolve(bridge.getState())).then((first) => {
      if (first === undefined) {
        finish('unsupported')
      } else if (isTowerState(first)) {
        finish(first)
      } else {
        fail()
      }
    }, fail)
  }
  attempt(0)
  return () => {
    live = false
    clearTimeout(timer)
  }
}

export type TowerStateRead = {
  /** Null until read. */
  state: TowerState | null
  /** Null while loading and once a state is in hand. */
  error: TowerStateError | null
  /** After unreadable, reads again with the same retries; does nothing otherwise. */
  retry: () => void
}

type Held = {
  bridge: TowerBridge | null
  state: TowerState | null
  error: TowerStateError | null
  round: number
}

const fresh = (bridge: TowerBridge | null): Held => ({
  bridge,
  state: null,
  error: bridge ? null : 'unsupported',
  round: 0
})

/** The office's state as the main process holds it, and why it is missing when it cannot be had. */
export function useTowerState(bridge: TowerBridge | null): TowerStateRead {
  const [held, setHeld] = useState<Held>(() => fresh(bridge))
  // A state of another bridge says nothing about this one's revisions.
  const current = held.bridge === bridge ? held : fresh(bridge)
  const { round } = current
  useEffect(() => {
    if (!bridge) {
      return undefined
    }
    const take = (next: TowerState): void =>
      setHeld((cur) => {
        const own = cur.bridge === bridge ? cur : fresh(bridge)
        const state = newerTowerState(own.state, next)
        return own === cur && state === cur.state && cur.error === null
          ? cur
          : { ...own, state, error: null }
      })
    const stopChanges = bridge.onChanged((next) => {
      if (isTowerState(next)) {
        take(next)
      }
    })
    const stopRead = readTowerStateWithRetries(bridge, (result) => {
      if (typeof result !== 'string') {
        take(result)
        return
      }
      // A broadcast that arrived meanwhile is the state; the failed read says nothing more.
      setHeld((cur) => {
        const own = cur.bridge === bridge ? cur : fresh(bridge)
        return own.state ? own : { ...own, error: result }
      })
    })
    return () => {
      stopChanges()
      stopRead()
    }
  }, [bridge, round])
  const retry = useCallback(
    () =>
      setHeld((cur) =>
        cur.error === 'unreadable' && cur.bridge
          ? { ...cur, error: null, round: cur.round + 1 }
          : cur
      ),
    []
  )
  return { state: current.state, error: current.error, retry }
}
