import { useCallback, useEffect, useRef, useState } from 'react'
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
 * then the round ends unreadable. An answer of `undefined` is a client without the service.
 * Every state any read answers with is handed over, however late and in whatever order, even after the round
 * ended or was stopped: the caller keeps the highest revision. The returned stop ends only the retrying.
 */
export function readTowerStateWithRetries(
  bridge: Pick<TowerBridge, 'getState'>,
  onState: (state: TowerState) => void,
  onEnd: (error: TowerStateError) => void
): () => void {
  let live = true
  let timer: ReturnType<typeof setTimeout> | undefined
  const end = (error: TowerStateError | null): void => {
    if (live) {
      live = false
      clearTimeout(timer)
      if (error) {
        onEnd(error)
      }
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
        end('unreadable')
        return
      }
      timer = setTimeout(() => attempt(retriesUsed + 1), TOWER_STATE_RETRY_DELAYS_MS[retriesUsed])
    }
    timer = setTimeout(fail, TOWER_STATE_READ_TIMEOUT_MS)
    new Promise<unknown>((resolve) => resolve(bridge.getState())).then((first) => {
      if (isTowerState(first)) {
        end(null)
        onState(first)
      } else if (first === undefined) {
        end('unsupported')
      } else {
        fail()
      }
    }, fail)
  }
  attempt(0)
  return () => end(null)
}

export type TowerStateRead = {
  /** Null until read. */
  state: TowerState | null
  /** Null while loading and once a state is in hand. */
  error: TowerStateError | null
  /** After unreadable, reads again with the same retries; does nothing otherwise. */
  retry: () => void
  /** How many times retry() started a round. */
  retries: number
}

type Held = {
  bridge: TowerBridge | null
  state: TowerState | null
  error: TowerStateError | null
  retries: number
}

const fresh = (bridge: TowerBridge | null): Held => ({
  bridge,
  state: null,
  error: bridge ? null : 'unsupported',
  retries: 0
})

/**
 * The office's state as the main process holds it, and why it is missing when it cannot be had. Any answer or
 * broadcast with a higher revision than the one in hand is taken, whichever read returned it.
 */
export function useTowerState(bridge: TowerBridge | null): TowerStateRead {
  const [held, setHeld] = useState<Held>(() => fresh(bridge))
  // A state of another bridge says nothing about this one's revisions.
  const current = held.bridge === bridge ? held : fresh(bridge)
  const again = useRef<() => void>(() => {})
  useEffect(() => {
    if (!bridge) {
      return undefined
    }
    let mounted = true
    let unreadable = false
    let hasState = false
    const own = (cur: Held): Held => (cur.bridge === bridge ? cur : fresh(bridge))
    const take = (next: unknown): void => {
      if (!mounted || !isTowerState(next)) {
        return
      }
      unreadable = false
      hasState = true
      setHeld((cur) => {
        const mine = own(cur)
        const state = newerTowerState(mine.state, next)
        return mine === cur && state === cur.state && cur.error === null
          ? cur
          : { ...mine, state, error: null }
      })
    }
    let stopRound = (): void => {}
    const startRound = (): void => {
      // The reads of the round before stay out: a state one of them still answers with is taken.
      stopRound()
      stopRound = readTowerStateWithRetries(bridge, take, (error) => {
        // A broadcast that arrived meanwhile is the state; the failed read says nothing more.
        if (!mounted || hasState) {
          return
        }
        unreadable = error === 'unreadable'
        setHeld((cur) => ({ ...own(cur), error }))
      })
    }
    again.current = () => {
      if (unreadable) {
        unreadable = false
        setHeld((cur) => ({ ...own(cur), error: null, retries: own(cur).retries + 1 }))
        startRound()
      }
    }
    const stopChanges = bridge.onChanged(take)
    startRound()
    return () => {
      mounted = false
      again.current = () => {}
      stopChanges()
      stopRound()
    }
  }, [bridge])
  const retry = useCallback(() => again.current(), [])
  return { state: current.state, error: current.error, retry, retries: current.retries }
}
