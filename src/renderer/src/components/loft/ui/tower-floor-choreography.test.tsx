// @vitest-environment happy-dom
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { TowerSceneModule } from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { sampleTowerView } from '../tower-sample-view'
import type { TowerView } from '../tower-view-contract'
import { TowerViewport, type TowerViewportHandle } from './TowerViewport'
import {
  ARRIVAL_HIGHLIGHT_DURATION_MS,
  FLOOR_EXPANSION_DURATION_MS
} from './tower-floor-choreography'

const noopScene: TowerSceneModule = {
  ...towerScene,
  pickPixelScale: () => 2,
  mountFloor: () => ({
    update: () => {},
    setVisible: () => {},
    playConstruction: () => Promise.resolve(),
    playArrival: () => Promise.resolve(),
    playCue: () => {},
    destroy: () => {}
  }),
  mountRoof: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
  mountGround: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
  mountCourierLayer: () => ({
    send: () => Promise.resolve(),
    update: () => {},
    destroy: () => {}
  })
}

function viewportElement(
  view: TowerView,
  animate = true,
  scene: TowerSceneModule = noopScene,
  ref?: React.RefObject<TowerViewportHandle | null>
) {
  return (
    <TooltipProvider>
      <TowerViewport
        ref={ref}
        floors={view.floors}
        teamCounts={view.counts}
        scene={scene}
        theme="light"
        animate={animate}
        selectedMemberId={null}
        onSelectMember={() => {}}
        onSelectEmptySeat={() => {}}
        onSelectCommanderBoard={() => {}}
      />
    </TooltipProvider>
  )
}

function floorSlotHeight(floor: number): number {
  const el = document.querySelector<HTMLElement>(`[data-tower-floor="${floor}"]`)
  return el ? Number.parseFloat(el.style.height) : -1
}

function floorPlates(floor: number): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`[data-tower-floor="${floor}"] .tower-plate`)]
}

function withMemberStatus(
  view: TowerView,
  memberId: string,
  status: 'running' | 'failed'
): TowerView {
  const updateMember = <T extends TowerView['members'][number]>(m: T): T =>
    m.memberId === memberId ? { ...m, status } : m
  return {
    ...view,
    members: view.members.map(updateMember),
    floors: view.floors.map((floor) =>
      floor.kind === 'commander'
        ? { ...floor, commander: floor.commander ? updateMember(floor.commander) : null }
        : { ...floor, seats: floor.seats.map((m) => (m ? updateMember(m) : null)) }
    )
  }
}

function attachDynamicScrollMetrics(
  scrollEl: HTMLDivElement,
  clientHeight: number,
  baseChromeHeight: number
): { getScrollTop: () => number; setScrollTop: (value: number) => void } {
  let scrollTop = 0
  const computeScrollHeight = (): number => {
    let floorsTotal = 0
    for (const slot of scrollEl.querySelectorAll<HTMLElement>('.tower-floor-slot')) {
      const h = Number.parseFloat(slot.style.height)
      floorsTotal += Number.isFinite(h) ? h : 0
    }
    return Math.max(clientHeight, baseChromeHeight + floorsTotal)
  }
  Object.defineProperty(scrollEl, 'clientHeight', {
    configurable: true,
    get: () => clientHeight
  })
  Object.defineProperty(scrollEl, 'scrollHeight', {
    configurable: true,
    get: computeScrollHeight
  })
  Object.defineProperty(scrollEl, 'scrollTop', {
    configurable: true,
    get: () => {
      const maxScroll = Math.max(0, computeScrollHeight() - clientHeight)
      return Math.min(scrollTop, maxScroll)
    },
    set: (value: number) => {
      const maxScroll = Math.max(0, computeScrollHeight() - clientHeight)
      scrollTop = Math.max(0, Math.min(value, maxScroll))
    }
  })
  return {
    getScrollTop: () => scrollEl.scrollTop,
    setScrollTop: (value: number) => {
      scrollEl.scrollTop = value
      scrollEl.dispatchEvent(new Event('scroll'))
    }
  }
}

describe('TowerViewport floor expansion, contraction, and arrival-highlight convergence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('converges 5->6 expansion to full height and clears highlight when a new view arrives on frame 1', async () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true))

    rerender(viewportElement(view6, true))
    expect(floorSlotHeight(2)).toBe(0)
    // Flush noopScene's resolved playConstruction() promise
    await act(async () => {
      await Promise.resolve()
    })
    expect(
      document.querySelector('[data-tower-seat="2-0"] [data-tower-highlight="arrival"]')
    ).toBeTruthy()

    // Frame 1 (before rAF settles): 6th member flips running -> failed
    rerender(viewportElement(withMemberStatus(view6, 'sample-r06', 'failed'), true))

    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 32)
    })
    expect(floorSlotHeight(2)).toBe(320)

    act(() => {
      vi.advanceTimersByTime(ARRIVAL_HIGHLIGHT_DURATION_MS)
    })
    expect(document.querySelector('[data-tower-highlight="arrival"]')).toBeNull()
  })

  it('immediately settles 5->6 expansion to full height when paused on frame 1', () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true))

    rerender(viewportElement(view6, true))
    expect(floorSlotHeight(2)).toBe(0)

    // Pause before rAF fires: must immediately settle to 320px and show all plates
    rerender(viewportElement(view6, false))
    expect(floorSlotHeight(2)).toBe(320)
    expect(floorPlates(2).every((p) => p.dataset.towerPlateHidden === undefined)).toBe(true)
  })

  it('converges 5->6 expansion and clears highlight across 10 consecutive frame view updates', async () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true))

    rerender(viewportElement(view6, true))
    await act(async () => {
      await Promise.resolve()
    })
    const observedHeights: number[] = [floorSlotHeight(2)]
    for (let frame = 0; frame < 10; frame += 1) {
      rerender(
        viewportElement(
          withMemberStatus(view6, 'sample-r06', frame % 2 === 0 ? 'failed' : 'running'),
          true
        )
      )
      act(() => {
        vi.advanceTimersByTime(16)
      })
      observedHeights.push(floorSlotHeight(2))
    }

    for (let i = 1; i < observedHeights.length; i += 1) {
      expect(observedHeights[i]).toBeGreaterThanOrEqual(observedHeights[i - 1])
    }

    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS)
    })
    expect(floorSlotHeight(2)).toBe(320)

    act(() => {
      vi.advanceTimersByTime(ARRIVAL_HIGHLIGHT_DURATION_MS)
    })
    expect(document.querySelector('[data-tower-highlight="arrival"]')).toBeNull()
  })

  it('converges cleanly when 5->6 expansion is interrupted mid-flight by 6->5 contraction', () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true))

    rerender(viewportElement(view6, true))
    expect(floorSlotHeight(2)).toBe(0)

    rerender(viewportElement(view5, true))
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 100)
    })

    expect(document.querySelectorAll('[data-tower-floor]').length).toBe(2)
    expect(document.querySelector('[data-tower-contracting-floor]')).toBeNull()
    expect(floorSlotHeight(2)).toBe(320)
    expect(floorSlotHeight(1)).toBe(320)
    expect(document.querySelector('[data-tower-highlight="arrival"]')).toBeNull()
  })

  it('converges 6->5 contraction cleanly across a view update and settles immediately on Pause', () => {
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const { rerender } = render(viewportElement(view6, true))

    rerender(viewportElement(view5, true))
    expect(document.querySelector('[data-tower-contracting-floor="2"]')).toBeTruthy()
    expect(document.querySelectorAll('[data-tower-floor]').length).toBe(2)

    rerender(viewportElement(withMemberStatus(view5, 'sample-r01', 'failed'), true))
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 64)
    })
    expect(document.querySelector('[data-tower-contracting-floor]')).toBeNull()

    rerender(viewportElement(view6, true))
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 64)
    })
    rerender(viewportElement(view5, true))
    expect(document.querySelector('[data-tower-contracting-floor="2"]')).toBeTruthy()

    rerender(viewportElement(view5, false))
    expect(document.querySelector('[data-tower-contracting-floor]')).toBeNull()
  })

  it('drives strictly monotonic rAF expansion (0 -> fullHeight) and contraction (fullHeight -> 0)', () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true))

    rerender(viewportElement(view6, true))
    const expEl = document.querySelector<HTMLElement>('[data-tower-floor="2"]')
    expect(expEl).toBeTruthy()
    const expHeights: number[] = [Number.parseFloat(expEl?.style.height ?? '-1')]

    for (let step = 0; step < 22; step += 1) {
      act(() => {
        vi.advanceTimersByTime(16)
      })
      expHeights.push(Number.parseFloat(expEl?.style.height ?? '-1'))
    }
    expect(expHeights[0]).toBe(0)
    expect(expHeights.at(-1)).toBe(320)
    expect(expHeights.some((h) => h > 0 && h < 320)).toBe(true)
    for (let i = 1; i < expHeights.length; i += 1) {
      expect(expHeights[i]).toBeGreaterThanOrEqual(expHeights[i - 1])
    }

    rerender(viewportElement(view5, true))
    const conEl = document.querySelector<HTMLElement>('[data-tower-contracting-floor="2"]')
    expect(conEl).toBeTruthy()
    const conHeights: number[] = [Number.parseFloat(conEl?.style.height ?? '-1')]
    expect(conHeights[0]).toBe(320)

    for (let step = 0; step < 22; step += 1) {
      act(() => {
        vi.advanceTimersByTime(16)
      })
      if (conEl?.isConnected) {
        conHeights.push(Number.parseFloat(conEl.style.height))
      }
    }
    expect(conHeights.some((h) => h > 0 && h < 320)).toBe(true)
    for (let i = 1; i < conHeights.length; i += 1) {
      expect(conHeights[i]).toBeLessThanOrEqual(conHeights[i - 1])
    }
    expect(document.querySelector('[data-tower-contracting-floor="2"]')).toBeNull()
  })

  it('calls playConstruction() before height > 0, hides seat plates while keeping keyboard/search focus working, then reveals plates and starts 2s highlight on resolve', async () => {
    let resolveConstruction: (() => void) | null = null
    let heightAtConstructionCall = -1
    const playConstructionSpy = vi.fn(() => {
      heightAtConstructionCall = floorSlotHeight(2)
      return new Promise<void>((resolve) => {
        resolveConstruction = resolve
      })
    })
    const playArrivalSpy = vi.fn(() => Promise.resolve())
    const spyScene: TowerSceneModule = {
      ...noopScene,
      mountFloor: (_canvas, initialScene) => ({
        update: () => {},
        setVisible: () => {},
        playConstruction: initialScene.floor === 2 ? playConstructionSpy : () => Promise.resolve(),
        playArrival: initialScene.floor === 2 ? playArrivalSpy : () => Promise.resolve(),
        playCue: () => {},
        destroy: () => {}
      })
    }

    const viewportRef = createRef<TowerViewportHandle>()
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true, spyScene, viewportRef))

    // Frame 0: playConstruction() is called BEFORE height > 0; floor chip stays visible; all 5 seat plates/+ pills hidden.
    rerender(viewportElement(view6, true, spyScene, viewportRef))
    expect(playConstructionSpy).toHaveBeenCalledTimes(1)
    expect(heightAtConstructionCall).toBe(0)
    expect(document.querySelector('[data-tower-floor="2"] .tower-floor-chip')).toBeTruthy()
    const hiddenPlates = floorPlates(2)
    expect(hiddenPlates.length).toBe(5)
    expect(hiddenPlates.every((p) => p.dataset.towerPlateHidden === 'true')).toBe(true)
    // Highlight does NOT start while plates are hidden during construction.
    expect(document.querySelector('[data-tower-highlight="arrival"]')).toBeNull()

    // Keyboard navigation and search-locate to the newly added member work cleanly during construction.
    expect(viewportRef.current?.focusSeat('2-0', true)).toBe(true)
    const seat20 = document.querySelector<HTMLButtonElement>('[data-tower-seat="2-0"]')!
    expect(document.activeElement).toBe(seat20)
    fireEvent.keyDown(seat20, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(document.querySelector('[data-tower-seat="2-1"]'))

    // Even after 280ms height expansion finishes and 1500ms passes while playConstruction() is still pending,
    // plates remain hidden and highlight has not started or expired prematurely.
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(floorSlotHeight(2)).toBe(320)
    expect(playConstructionSpy).toHaveBeenCalledTimes(1)
    expect(floorPlates(2).every((p) => p.dataset.towerPlateHidden === 'true')).toBe(true)
    expect(playArrivalSpy).not.toHaveBeenCalled()

    // When playConstruction() resolves: plates & '+' pills appear together, playArrival(0) runs, and 2s highlight starts NOW.
    await act(async () => {
      resolveConstruction?.()
      await Promise.resolve()
    })
    expect(floorPlates(2).every((p) => p.dataset.towerPlateHidden === undefined)).toBe(true)
    expect(playArrivalSpy).toHaveBeenCalledTimes(1)
    expect(playArrivalSpy).toHaveBeenCalledWith(0)
    expect(
      document.querySelector('[data-tower-seat="2-0"] [data-tower-highlight="arrival"]')
    ).toBeTruthy()

    // Still highlighted after 1.5s, then clears after full 2s.
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(
      document.querySelector('[data-tower-seat="2-0"] [data-tower-highlight="arrival"]')
    ).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(document.querySelector('[data-tower-highlight="arrival"]')).toBeNull()
  })

  it('clears hidden plates without leaks across all 4 interruptions and shows plates immediately when animate=false', async () => {
    const constructionResolvers: (() => void)[] = []
    const playArrivalSpy = vi.fn(() => Promise.resolve())
    const spyScene: TowerSceneModule = {
      ...noopScene,
      mountFloor: (_canvas, initialScene) => ({
        update: () => {},
        setVisible: () => {},
        playConstruction:
          initialScene.floor === 2
            ? () =>
                new Promise<void>((resolve) => {
                  constructionResolvers.push(resolve)
                })
            : () => Promise.resolve(),
        playArrival: initialScene.floor === 2 ? playArrivalSpy : () => Promise.resolve(),
        playCue: () => {},
        destroy: () => {}
      })
    }

    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })

    // (0) animate=false from start: frame 1 is final state with all plates visible immediately.
    const r0 = render(viewportElement(view5, false, spyScene))
    r0.rerender(viewportElement(view6, false, spyScene))
    expect(floorSlotHeight(2)).toBe(320)
    expect(floorPlates(2).every((p) => p.dataset.towerPlateHidden === undefined)).toBe(true)
    r0.unmount()

    // (a) animate flips true -> false mid-construction: plates immediately return to visible; stale resolve does not fire arrival.
    const r1 = render(viewportElement(view5, true, spyScene))
    r1.rerender(viewportElement(view6, true, spyScene))
    expect(floorPlates(2).every((p) => p.dataset.towerPlateHidden === 'true')).toBe(true)
    r1.rerender(viewportElement(view6, false, spyScene))
    expect(floorPlates(2).every((p) => p.dataset.towerPlateHidden === undefined)).toBe(true)
    await act(async () => {
      constructionResolvers.pop()?.()
      await Promise.resolve()
    })
    expect(playArrivalSpy).not.toHaveBeenCalled()
    r1.unmount()

    // (b) 5 -> 6 -> 5 contraction mid-construction: clears construction cleanly; stale resolve does not fire arrival.
    const r2 = render(viewportElement(view5, true, spyScene))
    r2.rerender(viewportElement(view6, true, spyScene))
    r2.rerender(viewportElement(view5, true, spyScene))
    await act(async () => {
      constructionResolvers.pop()?.()
      await Promise.resolve()
    })
    expect(playArrivalSpy).not.toHaveBeenCalled()
    r2.unmount()

    // (c) Scroll-out resolves playConstruction() early: plates immediately return to visible.
    const r3 = render(viewportElement(view5, true, spyScene))
    r3.rerender(viewportElement(view6, true, spyScene))
    expect(floorPlates(2).every((p) => p.dataset.towerPlateHidden === 'true')).toBe(true)
    await act(async () => {
      constructionResolvers.pop()?.()
      await Promise.resolve()
    })
    expect(floorPlates(2).every((p) => p.dataset.towerPlateHidden === undefined)).toBe(true)
    r3.unmount()

    // (d) Unmount mid-construction: stale resolve causes no errors or arrival calls.
    playArrivalSpy.mockClear()
    const r4 = render(viewportElement(view5, true, spyScene))
    r4.rerender(viewportElement(view6, true, spyScene))
    r4.unmount()
    await act(async () => {
      constructionResolvers.pop()?.()
      await Promise.resolve()
    })
    expect(playArrivalSpy).not.toHaveBeenCalled()
  })

  it('preserves commander canvas identity and mounts new regular floor canvas synchronously on frame 0', () => {
    let commanderMounts = 0
    let regular2Mounts = 0
    const spyScene: TowerSceneModule = {
      ...noopScene,
      mountFloor: (_canvas, initialScene) => {
        if (initialScene.kind === 'commander') {
          commanderMounts += 1
        } else if (initialScene.floor === 2) {
          regular2Mounts += 1
        }
        return {
          update: () => {},
          setVisible: () => {},
          playConstruction: () => Promise.resolve(),
          playArrival: () => Promise.resolve(),
          playCue: () => {},
          destroy: () => {}
        }
      }
    }

    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true, spyScene))

    const commanderCanvasBefore = document.querySelector(
      '[data-tower-floor-kind="commander"] canvas'
    )
    expect(commanderCanvasBefore).toBeInstanceOf(HTMLCanvasElement)
    expect(commanderMounts).toBe(1)

    rerender(viewportElement(view6, true, spyScene))
    const commanderCanvasAfterExpand = document.querySelector(
      '[data-tower-floor-kind="commander"] canvas'
    )
    const regular2CanvasFrame0 = document.querySelector('[data-tower-floor="2"] canvas')
    expect(commanderCanvasAfterExpand).toBe(commanderCanvasBefore)
    expect(commanderMounts).toBe(1)
    expect(regular2CanvasFrame0).toBeInstanceOf(HTMLCanvasElement)
    expect(regular2Mounts).toBe(1)

    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 32)
    })

    rerender(viewportElement(view5, true, spyScene))
    expect(document.querySelector('[data-tower-floor-kind="commander"] canvas')).toBe(
      commanderCanvasBefore
    )
    expect(commanderMounts).toBe(1)
  })

  it('applies synchronous relative scrollTop compensation across user scroll, contraction clamp, and animate=false', () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { container, rerender } = render(viewportElement(view5, true))
    const scrollEl = container.querySelector<HTMLDivElement>('.tower-stage')
    expect(scrollEl).toBeTruthy()
    const scroll = attachDynamicScrollMetrics(scrollEl!, 960, 136)

    rerender(viewportElement(withMemberStatus(view5, 'sample-r01', 'running'), true))
    expect(scroll.getScrollTop()).toBe(0)

    // 5 -> 6 animated (280ms easeOutCubic): at 160ms height is ~295px (scrollTop ~111 > 20)
    rerender(viewportElement(view6, true))
    act(() => {
      vi.advanceTimersByTime(160)
    })
    const midScroll = scroll.getScrollTop()
    expect(midScroll).toBeGreaterThan(20)
    scroll.setScrollTop(midScroll - 20)
    const afterManual = scroll.getScrollTop()
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS)
    })
    expect(scroll.getScrollTop()).toBeLessThan(136)
    expect(scroll.getScrollTop()).toBeGreaterThanOrEqual(afterManual)

    scroll.setScrollTop(136)
    rerender(viewportElement(view5, true))
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 64)
    })
    expect(scroll.getScrollTop()).toBe(0)

    rerender(viewportElement(view5, false))
    rerender(viewportElement(view6, false))
    expect(floorSlotHeight(2)).toBe(320)
    expect(scroll.getScrollTop()).toBe(136)

    rerender(viewportElement(view5, false))
    expect(scroll.getScrollTop()).toBe(0)
  })

  it('corrects viewport scroll after floor expansion settles for active locate and cancels on manual scroll or teardown', () => {
    const view10 = sampleTowerView({ regular: 10, language: 'en' })
    const view11 = sampleTowerView({ regular: 11, language: 'en' })
    const viewportRef = createRef<TowerViewportHandle>()
    const { container, rerender } = render(viewportElement(view10, true, noopScene, viewportRef))
    const scrollEl = container.querySelector<HTMLDivElement>('.tower-stage')!

    // 1. Active locate during 10 -> 11 opening re-scrolls target floor 3F into view once settled
    rerender(viewportElement(view11, true, noopScene, viewportRef))
    const floor3El = document.querySelector<HTMLElement>('[data-tower-floor="3"]')!
    const scrollIntoViewSpy = vi.spyOn(floor3El, 'scrollIntoView').mockImplementation(() => {})
    viewportRef.current?.scrollToFloor(3, 'sample-r11')
    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)

    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 32)
    })
    // Post-settlement locate correction ran once after floor reached 320px
    expect(floorSlotHeight(3)).toBe(320)
    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(2)

    // 2. Manual user scroll (wheel) cancels pending correction so user scroll is never stolen
    rerender(viewportElement(view10, true, noopScene, viewportRef))
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 32)
    })
    rerender(viewportElement(view11, true, noopScene, viewportRef))
    const floor3Again = document.querySelector<HTMLElement>('[data-tower-floor="3"]')!
    const spy2 = vi.spyOn(floor3Again, 'scrollIntoView').mockImplementation(() => {})
    viewportRef.current?.scrollToFloor(3, 'sample-r11')
    expect(spy2).toHaveBeenCalledTimes(1)
    fireEvent.wheel(scrollEl)
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 32)
    })
    expect(spy2).toHaveBeenCalledTimes(1)

    // 3. Passive expansion without active locate NEVER calls scrollIntoView
    rerender(viewportElement(view10, true, noopScene, viewportRef))
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 32)
    })
    rerender(viewportElement(view11, true, noopScene, viewportRef))
    const floor3Passive = document.querySelector<HTMLElement>('[data-tower-floor="3"]')!
    const spyPassive = vi.spyOn(floor3Passive, 'scrollIntoView').mockImplementation(() => {})
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 32)
    })
    expect(spyPassive).not.toHaveBeenCalled()
  })

  it('aligns pending active locate when animate flips false mid-expansion (Pause), unless user scrolled manually', () => {
    const view10 = sampleTowerView({ regular: 10, language: 'en' })
    const view11 = sampleTowerView({ regular: 11, language: 'en' })
    const viewportRef = createRef<TowerViewportHandle>()
    const { container, rerender } = render(viewportElement(view10, true, noopScene, viewportRef))
    const scrollEl = container.querySelector<HTMLDivElement>('.tower-stage')!

    // Start 10 -> 11 expansion, active locate at 16ms, then Pause (animate -> false) at 176ms with NO manual scroll
    rerender(viewportElement(view11, true, noopScene, viewportRef))
    const floor3El = document.querySelector<HTMLElement>('[data-tower-floor="3"]')!
    const heightsAtScrollIntoView: number[] = []
    const scrollSpy = vi.spyOn(floor3El, 'scrollIntoView').mockImplementation(() => {
      heightsAtScrollIntoView.push(floorSlotHeight(3))
    })

    act(() => {
      vi.advanceTimersByTime(16)
    })
    viewportRef.current?.scrollToFloor(3, 'sample-r11')
    expect(scrollSpy).toHaveBeenCalledTimes(1)
    expect(heightsAtScrollIntoView[0]).toBeLessThan(320)

    act(() => {
      vi.advanceTimersByTime(160)
    })
    // Flip animate -> false mid-expansion: snaps floor 3 to 320px and aligns active locate post-snap
    rerender(viewportElement(view11, false, noopScene, viewportRef))
    expect(floorSlotHeight(3)).toBe(320)
    expect(scrollSpy).toHaveBeenCalledTimes(2)
    expect(heightsAtScrollIntoView[1]).toBe(320)

    // Repeat with manual wheel scroll before Pause: correction MUST remain cancelled
    scrollSpy.mockRestore()
    rerender(viewportElement(view10, true, noopScene, viewportRef))
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 32)
    })
    rerender(viewportElement(view11, true, noopScene, viewportRef))
    const floor3Manual = document.querySelector<HTMLElement>('[data-tower-floor="3"]')!
    const manualSpy = vi.spyOn(floor3Manual, 'scrollIntoView').mockImplementation(() => {})
    act(() => {
      vi.advanceTimersByTime(16)
    })
    viewportRef.current?.scrollToFloor(3, 'sample-r11')
    expect(manualSpy).toHaveBeenCalledTimes(1)
    fireEvent.wheel(scrollEl)
    act(() => {
      vi.advanceTimersByTime(120)
    })
    rerender(viewportElement(view11, false, noopScene, viewportRef))
    expect(floorSlotHeight(3)).toBe(320)
    expect(manualSpy).toHaveBeenCalledTimes(1)
  })

  it('plays arrival once and expires highlight after 2s when a contracting floor is re-added mid-contraction', () => {
    const playConstructionSpy = vi.fn(() => Promise.resolve())
    const playArrivalSpy = vi.fn(() => Promise.resolve())
    const spyScene: TowerSceneModule = {
      ...noopScene,
      mountFloor: (_canvas, initialScene) => ({
        update: () => {},
        setVisible: () => {},
        playConstruction: initialScene.floor === 2 ? playConstructionSpy : () => Promise.resolve(),
        playArrival: initialScene.floor === 2 ? playArrivalSpy : () => Promise.resolve(),
        playCue: () => {},
        destroy: () => {}
      })
    }

    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    // Different newly seated member on floor 2 when re-added mid-contraction
    const view6NewMember: TowerView = {
      ...view6,
      members: view6.members.map((m) =>
        m.memberId === 'sample-r06' ? { ...m, memberId: 'sample-r06-new', name: 'NewAgent' } : m
      ),
      floors: view6.floors.map((floor) =>
        floor.kind === 'regular' && floor.floor === 2
          ? {
              ...floor,
              seats: floor.seats.map((m) =>
                m?.memberId === 'sample-r06'
                  ? { ...m, memberId: 'sample-r06-new', name: 'NewAgent' }
                  : m
              )
            }
          : floor
      )
    }

    const { rerender } = render(viewportElement(view6, true, spyScene))
    playConstructionSpy.mockClear()
    playArrivalSpy.mockClear()

    // Start 6 -> 5 contraction and advance partway (< 280ms so floor 2 still has height > 0)
    rerender(viewportElement(view5, true, spyScene))
    act(() => {
      vi.advanceTimersByTime(80)
    })
    const conEl = document.querySelector<HTMLElement>('[data-tower-contracting-floor="2"]')
    expect(conEl).toBeTruthy()
    expect(Number.parseFloat(conEl?.style.height ?? '0')).toBeGreaterThan(0)

    // Re-add floor 2 mid-contraction with a brand-new member
    rerender(viewportElement(view6NewMember, true, spyScene))
    // Floor was not opening from 0px: playConstruction() skipped, playArrival(0) called once, highlight active
    expect(playConstructionSpy).not.toHaveBeenCalled()
    expect(playArrivalSpy).toHaveBeenCalledTimes(1)
    expect(playArrivalSpy).toHaveBeenCalledWith(0)
    expect(
      document.querySelector('[data-tower-seat="2-0"] [data-tower-highlight="arrival"]')
    ).toBeTruthy()

    // Highlight MUST expire after 2s (not stuck forever!)
    act(() => {
      vi.advanceTimersByTime(ARRIVAL_HIGHLIGHT_DURATION_MS + 50)
    })
    expect(document.querySelector('[data-tower-highlight="arrival"]')).toBeNull()
  })
})
