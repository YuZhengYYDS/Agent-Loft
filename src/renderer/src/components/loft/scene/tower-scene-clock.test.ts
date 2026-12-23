// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as TowerSceneClockModule from './tower-scene-clock'

function setVisibilityState(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state
  })
}

function dispatchVisibilityChange(state: DocumentVisibilityState): void {
  setVisibilityState(state)
  document.dispatchEvent(new Event('visibilitychange'))
}

async function loadFreshClock(): Promise<typeof TowerSceneClockModule> {
  vi.resetModules()
  return import('./tower-scene-clock')
}

describe('tower-scene-clock visibility pause/resume', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setVisibilityState('visible')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('ticks at 10fps while document.visibilityState is visible (including never-shown visible windows)', async () => {
    const { currentTowerTick, subscribeTowerClock } = await loadFreshClock()
    const ticks: number[] = []
    const unsubscribe = subscribeTowerClock((tick) => ticks.push(tick))

    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(350)
    expect(ticks).toEqual([1, 2, 3])
    expect(currentTowerTick()).toBe(3)

    unsubscribe()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('stops interval with 0 ticks while hidden and restarts on resume while listeners remain', async () => {
    const { currentTowerTick, subscribeTowerClock } = await loadFreshClock()
    const ticks: number[] = []
    const unsubscribe = subscribeTowerClock((tick) => ticks.push(tick))

    vi.advanceTimersByTime(200)
    expect(ticks).toEqual([1, 2])

    dispatchVisibilityChange('hidden')
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(ticks).toEqual([1, 2])
    expect(currentTowerTick()).toBe(2)

    dispatchVisibilityChange('visible')
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(200)
    expect(ticks).toEqual([1, 2, 3, 4])
    expect(currentTowerTick()).toBe(4)

    unsubscribe()
  })

  it('defers starting the interval when subscribed while hidden until visibility returns', async () => {
    setVisibilityState('hidden')
    const { subscribeTowerClock } = await loadFreshClock()
    const ticks: number[] = []
    const unsubscribe = subscribeTowerClock((tick) => ticks.push(tick))

    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(ticks).toEqual([])

    dispatchVisibilityChange('visible')
    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(200)
    expect(ticks).toEqual([1, 2])

    unsubscribe()
  })

  it('shares a single visibilitychange listener across subscribers and removes it on last unsubscribe', async () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    const removeSpy = vi.spyOn(document, 'removeEventListener')
    const { subscribeTowerClock } = await loadFreshClock()

    const firstTicks: number[] = []
    const secondTicks: number[] = []
    const unsubFirst = subscribeTowerClock((tick) => firstTicks.push(tick))
    const unsubSecond = subscribeTowerClock((tick) => secondTicks.push(tick))

    const visibilityAdds = (): number =>
      addSpy.mock.calls.filter(([eventName]) => eventName === 'visibilitychange').length
    const visibilityRemoves = (): number =>
      removeSpy.mock.calls.filter(([eventName]) => eventName === 'visibilitychange').length

    expect(visibilityAdds()).toBe(1)
    expect(visibilityRemoves()).toBe(0)

    unsubFirst()
    expect(visibilityRemoves()).toBe(0)
    expect(vi.getTimerCount()).toBe(1)

    vi.advanceTimersByTime(100)
    expect(firstTicks).toEqual([])
    expect(secondTicks).toEqual([1])

    unsubSecond()
    expect(vi.getTimerCount()).toBe(0)
    expect(visibilityRemoves()).toBe(1)

    dispatchVisibilityChange('hidden')
    dispatchVisibilityChange('visible')
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(500)
    expect(secondTicks).toEqual([1])
  })

  it('keeps working safely when document is undefined', async () => {
    vi.stubGlobal('document', undefined)
    const { subscribeTowerClock } = await loadFreshClock()
    const ticks: number[] = []
    const unsubscribe = subscribeTowerClock((tick) => ticks.push(tick))

    expect(vi.getTimerCount()).toBe(1)
    vi.advanceTimersByTime(200)
    expect(ticks).toEqual([1, 2])

    unsubscribe()
    expect(vi.getTimerCount()).toBe(0)
  })
})
