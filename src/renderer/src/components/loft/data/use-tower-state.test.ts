// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerState } from '../../../../../shared/tower/tower-state-contract'
import { emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { withFallback } from '@/web/preload-api/web-fallback-api'
import { getTowerBridge } from './tower-bridge'
import { newerTowerState, useTowerState } from './use-tower-state'

const at = (revision: number): TowerState => ({ ...emptyTowerState(), revision })

describe('newerTowerState', () => {
  it('never goes back to a lower revision, whichever arrives first', () => {
    const eight = at(8)
    expect(newerTowerState(eight, at(5)).revision).toBe(8)
    expect(newerTowerState(newerTowerState(null, eight), at(7)).revision).toBe(8)
    expect(newerTowerState(at(5), eight).revision).toBe(8)
    expect(newerTowerState(null, at(5)).revision).toBe(5)
  })

  it('keeps the state in hand on the same revision', () => {
    const held = at(8)
    expect(newerTowerState(held, at(8))).toBe(held)
  })
})

function bridgeOf(getState: () => Promise<unknown>): {
  bridge: TowerBridge
  reads: () => number
  broadcast: (state: TowerState) => void
} {
  let reads = 0
  let changed: (state: TowerState) => void = () => {}
  const bridge: TowerBridge = {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the hook must survive a bridge that answers anything.
    getState: () => (++reads, getState() as Promise<TowerState>),
    apply: () => Promise.reject(new Error('not used')),
    onChanged: (listener) => {
      changed = listener
      return () => {}
    },
    onCollabEvent: () => () => {}
  }
  return { bridge, reads: () => reads, broadcast: (state) => changed(state) }
}

const pass = async (ms: number): Promise<void> => {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

describe('useTowerState', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('is unsupported with no bridge, and nothing is loading', () => {
    const { result } = renderHook(() => useTowerState(null))
    expect(result.current.state).toBeNull()
    expect(result.current.error).toBe('unsupported')
  })

  it('is unsupported when the state resolves to undefined, without a retry', async () => {
    const { bridge, reads } = bridgeOf(() => Promise.resolve(undefined))
    const { result } = renderHook(() => useTowerState(bridge))
    expect(result.current.error).toBeNull()
    await pass(0)
    expect(result.current.error).toBe('unsupported')
    await pass(60_000)
    expect(reads()).toBe(1)
  })

  it('retries a failing read after 1, 2 and 4 seconds, then is unreadable until retry() runs the same round again', async () => {
    const { bridge, reads } = bridgeOf(() => Promise.reject(new Error('down')))
    const { result } = renderHook(() => useTowerState(bridge))
    await pass(0)
    expect(reads()).toBe(1)
    await pass(999)
    expect(reads()).toBe(1)
    await pass(1)
    expect(reads()).toBe(2)
    await pass(2_000)
    expect(reads()).toBe(3)
    await pass(3_999)
    expect(reads()).toBe(3)
    expect(result.current.error).toBeNull()
    await pass(1)
    expect(reads()).toBe(4)
    expect(result.current.error).toBe('unreadable')
    await pass(60_000)
    expect(reads()).toBe(4)

    act(() => result.current.retry())
    expect(result.current.error).toBeNull()
    await pass(0)
    expect(reads()).toBe(5)
    await pass(7_000)
    expect(reads()).toBe(8)
    expect(result.current.error).toBe('unreadable')
    expect(result.current.state).toBeNull()
  })

  it('counts a read that does not answer in 5 seconds as failed', async () => {
    const { bridge, reads } = bridgeOf(() => new Promise(() => {}))
    const { result } = renderHook(() => useTowerState(bridge))
    await pass(4_999)
    expect(reads()).toBe(1)
    await pass(1 + 1_000)
    expect(reads()).toBe(2)
    await pass(5_000 + 2_000)
    expect(reads()).toBe(3)
    await pass(5_000 + 4_000)
    expect(reads()).toBe(4)
    await pass(4_999)
    expect(result.current.error).toBeNull()
    await pass(1)
    expect(result.current.error).toBe('unreadable')
    expect(reads()).toBe(4)
  })

  it('reads the state on a later try, and retry() then does nothing', async () => {
    let fail = 2
    const { bridge, reads } = bridgeOf(() =>
      fail-- > 0 ? Promise.reject(new Error('down')) : Promise.resolve(at(3))
    )
    const { result } = renderHook(() => useTowerState(bridge))
    await pass(3_000)
    expect(reads()).toBe(3)
    expect(result.current.state?.revision).toBe(3)
    expect(result.current.error).toBeNull()
    act(() => result.current.retry())
    await pass(60_000)
    expect(reads()).toBe(3)
  })

  it('takes a broadcast as the state while reads fail, and stays readable after the round runs out', async () => {
    const { bridge, broadcast } = bridgeOf(() => Promise.reject(new Error('down')))
    const { result } = renderHook(() => useTowerState(bridge))
    await pass(1_500)
    act(() => broadcast(at(9)))
    expect(result.current.state?.revision).toBe(9)
    await pass(60_000)
    expect(result.current.error).toBeNull()
    expect(result.current.state?.revision).toBe(9)
  })

  /** Reads the test answers one by one, in the order they were sent. */
  function heldReads(): { bridge: TowerBridge; answer: ((state: TowerState) => void)[] } {
    const answer: ((state: TowerState) => void)[] = []
    const { bridge } = bridgeOf(() => new Promise((resolve) => answer.push(resolve)))
    return { bridge, answer }
  }

  it('ends on the higher revision when a timed-out read answers late, before the retry does', async () => {
    const { bridge, answer } = heldReads()
    const { result } = renderHook(() => useTowerState(bridge))
    await pass(6_000)
    expect(answer).toHaveLength(2)
    answer[0](at(2))
    await pass(0)
    expect(result.current.state?.revision).toBe(2)
    answer[1](at(7))
    await pass(0)
    expect(result.current.state?.revision).toBe(7)
    expect(result.current.error).toBeNull()
  })

  it('ends on the higher revision when the retry answers first and the timed-out read after it', async () => {
    const { bridge, answer } = heldReads()
    const { result } = renderHook(() => useTowerState(bridge))
    await pass(6_000)
    answer[1](at(7))
    await pass(0)
    expect(result.current.state?.revision).toBe(7)
    answer[0](at(2))
    await pass(0)
    expect(result.current.state?.revision).toBe(7)
  })

  it('takes a state that a read answers with after its round ended unreadable', async () => {
    const { bridge, answer } = heldReads()
    const { result } = renderHook(() => useTowerState(bridge))
    await pass(27_000)
    expect(result.current.error).toBe('unreadable')
    answer[3](at(4))
    await pass(0)
    expect(result.current.state?.revision).toBe(4)
    expect(result.current.error).toBeNull()
  })
})

describe('getTowerBridge in the web client', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is unsupported on every render of the real fallback api, which has no tower', async () => {
    vi.stubGlobal('api', withFallback({}, []))
    expect(getTowerBridge()).toBeNull()
    const { result, rerender } = renderHook(() => useTowerState(getTowerBridge()))
    for (let render = 0; render < 12; render++) {
      expect(result.current.error).toBe('unsupported')
      expect(result.current.state).toBeNull()
      rerender()
      await act(() => Promise.resolve())
    }
  })

  it('hands out one bridge for an api that has a tower, and its state loads', async () => {
    const { bridge, reads } = bridgeOf(() => Promise.resolve(at(3)))
    vi.stubGlobal('api', withFallback({ tower: bridge }, []))
    expect(getTowerBridge()).toBe(getTowerBridge())
    const { result, rerender } = renderHook(() => useTowerState(getTowerBridge()))
    for (let render = 0; render < 12; render++) {
      rerender()
      await act(() => Promise.resolve())
    }
    expect(result.current.state?.revision).toBe(3)
    expect(result.current.error).toBeNull()
    expect(reads()).toBe(1)
  })
})
