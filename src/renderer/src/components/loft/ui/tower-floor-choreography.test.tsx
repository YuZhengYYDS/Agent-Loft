// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { TowerSceneModule } from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { sampleTowerView } from '../tower-sample-view'
import type { TowerView } from '../tower-view-contract'
import { TowerViewport } from './TowerViewport'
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

function viewportElement(view: TowerView, animate = true, scene: TowerSceneModule = noopScene) {
  return (
    <TooltipProvider>
      <TowerViewport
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

  it('converges 5->6 expansion to full height and clears highlight when a new view arrives on frame 1', () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true))

    rerender(viewportElement(view6, true))
    expect(floorSlotHeight(2)).toBe(0)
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

    // Pause before rAF fires: must immediately settle to 320px without waiting for timers
    rerender(viewportElement(view6, false))
    expect(floorSlotHeight(2)).toBe(320)
  })

  it('converges 5->6 expansion and clears highlight across 10 consecutive frame view updates', () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true))

    rerender(viewportElement(view6, true))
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

    // Re-expand then contract and verify Pause settles contraction immediately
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

    for (let step = 0; step < 30; step += 1) {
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

  it('starts playConstruction() at t=0 on expansion start and runs playArrival() only after both height and construction settle', async () => {
    let resolveConstruction: (() => void) | null = null
    const playConstructionSpy = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveConstruction = resolve
        })
    )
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

    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true, spyScene))

    // Frame 0 (t=0): playConstruction() is called immediately at expansion start, while slot height is still 0px.
    rerender(viewportElement(view6, true, spyScene))
    expect(floorSlotHeight(2)).toBe(0)
    expect(playConstructionSpy).toHaveBeenCalledTimes(1)
    expect(playArrivalSpy).not.toHaveBeenCalled()

    // Height expansion finishes (440ms+), but playConstruction() has not settled yet:
    // playConstruction() must NOT be called a second time and playArrival() still waits.
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 32)
    })
    expect(floorSlotHeight(2)).toBe(320)
    expect(playConstructionSpy).toHaveBeenCalledTimes(1)
    expect(playArrivalSpy).not.toHaveBeenCalled()

    // Once playConstruction() resolves, playArrival() runs for the newly seated member.
    await act(async () => {
      resolveConstruction?.()
      await Promise.resolve()
    })
    expect(playArrivalSpy).toHaveBeenCalledTimes(1)
    expect(playArrivalSpy).toHaveBeenCalledWith(0)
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

    // 5 -> 6: commander stays the exact same canvas (zero unmount/remount), new 2F canvas mounts immediately on frame 0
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

    // 6 -> 5: commander still preserves the exact same canvas instance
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
    // 1536x1024-style desktop stage: clientHeight=960, roof(64)+ground(48)+padding(24)=136; 5-member height=776 (<960)
    const scroll = attachDynamicScrollMetrics(scrollEl!, 960, 136)

    // Sync initial metrics via a benign rerender (scrollHeight=960)
    rerender(viewportElement(withMemberStatus(view5, 'sample-r01', 'running'), true))
    expect(scroll.getScrollTop()).toBe(0)

    // 5 -> 6 animated: crosses 960 -> 1096 (+136 overflow); advance past crossing point (340ms -> ~247px)
    rerender(viewportElement(view6, true))
    act(() => {
      vi.advanceTimersByTime(340)
    })
    const midScroll = scroll.getScrollTop()
    expect(midScroll).toBeGreaterThan(20)
    // Simulate user scrolling up by 20px mid-flight: relative compensation must preserve this offset
    scroll.setScrollTop(midScroll - 20)
    const afterManual = scroll.getScrollTop()
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS)
    })
    // Remaining scrollHeight growth adds on top of user's adjusted offset rather than snapping back to 136
    expect(scroll.getScrollTop()).toBeLessThan(136)
    expect(scroll.getScrollTop()).toBeGreaterThanOrEqual(afterManual)

    // Reset to exact bottom (136), then contract 6 -> 5: clamps cleanly to 0
    scroll.setScrollTop(136)
    rerender(viewportElement(view5, true))
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 64)
    })
    expect(scroll.getScrollTop()).toBe(0)

    // animate=false: reaches exact final ground-anchored scrollTop (136) synchronously on frame 1, and returns to 0 on 6->5
    rerender(viewportElement(view5, false))
    rerender(viewportElement(view6, false))
    expect(floorSlotHeight(2)).toBe(320)
    expect(scroll.getScrollTop()).toBe(136)

    rerender(viewportElement(view5, false))
    expect(scroll.getScrollTop()).toBe(0)
  })
})
