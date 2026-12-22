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

function viewportElement(view: TowerView, animate = true) {
  return (
    <TooltipProvider>
      <TowerViewport
        floors={view.floors}
        teamCounts={view.counts}
        scene={noopScene}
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
      vi.advanceTimersByTime(64)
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
    }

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
      vi.advanceTimersByTime(64 + FLOOR_EXPANSION_DURATION_MS + 50)
    })
    expect(document.querySelector('[data-tower-contracting-floor]')).toBeNull()

    // Re-expand then contract and verify Pause settles contraction immediately
    rerender(viewportElement(view6, true))
    act(() => {
      vi.advanceTimersByTime(64)
    })
    rerender(viewportElement(view5, true))
    expect(document.querySelector('[data-tower-contracting-floor="2"]')).toBeTruthy()

    rerender(viewportElement(view5, false))
    expect(document.querySelector('[data-tower-contracting-floor]')).toBeNull()
  })

  it('commits strictly monotonic expansion (0 -> fullHeight) and contraction (fullHeight -> 0) trajectories', () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = render(viewportElement(view5, true))

    // Expansion 5 -> 6: frame 0 commits at 0px with transition:none (data-instant=true)
    rerender(viewportElement(view6, true))
    const expEl = document.querySelector<HTMLElement>('[data-tower-floor="2"]')!
    expect(expEl.dataset.instant).toBe('true')
    const expHeights: number[] = [Number.parseFloat(expEl.style.height)]

    for (let step = 0; step < 5; step += 1) {
      act(() => {
        vi.advanceTimersByTime(16)
      })
      expHeights.push(Number.parseFloat(expEl.style.height))
    }
    expect(expHeights[0]).toBe(0)
    expect(expHeights.at(-1)).toBe(320)
    expect(expEl.dataset.instant).toBeUndefined()
    for (let i = 1; i < expHeights.length; i += 1) {
      expect(expHeights[i]).toBeGreaterThanOrEqual(expHeights[i - 1])
    }

    // Contraction 6 -> 5: frame 0 holds at 320px with transition:none, then transitions monotonically to 0px
    rerender(viewportElement(view5, true))
    const conEl = document.querySelector<HTMLElement>('[data-tower-contracting-floor="2"]')!
    expect(conEl.dataset.instant).toBe('true')
    const conHeights: number[] = [Number.parseFloat(conEl.style.height)]
    expect(conHeights[0]).toBe(320)

    for (let step = 0; step < 5; step += 1) {
      act(() => {
        vi.advanceTimersByTime(16)
      })
      if (conEl.isConnected) {
        conHeights.push(Number.parseFloat(conEl.style.height))
      }
    }
    expect(conHeights.at(-1)).toBe(0)
    expect(conEl.dataset.instant).toBeUndefined()
    for (let i = 1; i < conHeights.length; i += 1) {
      expect(conHeights[i]).toBeLessThanOrEqual(conHeights[i - 1])
    }

    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 50)
    })
    expect(document.querySelector('[data-tower-contracting-floor="2"]')).toBeNull()
  })
})
