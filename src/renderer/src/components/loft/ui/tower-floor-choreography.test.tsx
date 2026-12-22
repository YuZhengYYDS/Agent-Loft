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

function renderViewport(view: TowerView, animate = true) {
  return render(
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
    const { rerender } = renderViewport(view5, true)

    // Frame 0: expand 5 -> 6 (2F starts collapsed at 0px pending rAF expansion)
    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view6.floors}
          teamCounts={view6.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    expect(floorSlotHeight(2)).toBe(0)
    expect(
      document.querySelector('[data-tower-seat="2-0"] [data-tower-highlight="arrival"]')
    ).toBeTruthy()

    // Frame 1 (before rAF settles): 6th member flips running -> failed
    const view6Failed = withMemberStatus(view6, 'sample-r06', 'failed')
    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view6Failed.floors}
          teamCounts={view6Failed.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    // Advance animation frames: 2F MUST expand to full 320px height
    act(() => {
      vi.advanceTimersByTime(64)
    })
    expect(floorSlotHeight(2)).toBe(320)

    // Advance past highlight duration: arrival highlight MUST clear
    act(() => {
      vi.advanceTimersByTime(ARRIVAL_HIGHLIGHT_DURATION_MS)
    })
    expect(document.querySelector('[data-tower-highlight="arrival"]')).toBeNull()
  })

  it('immediately settles 5->6 expansion to full height when paused on frame 1', () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = renderViewport(view5, true)

    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view6.floors}
          teamCounts={view6.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    expect(floorSlotHeight(2)).toBe(0)

    // Pause before rAF fires: must immediately settle to 320px without waiting for timers
    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view6.floors}
          teamCounts={view6.counts}
          scene={noopScene}
          theme="light"
          animate={false}
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    expect(floorSlotHeight(2)).toBe(320)
  })

  it('converges 5->6 expansion and clears highlight across 10 consecutive frame view updates', () => {
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const { rerender } = renderViewport(view5, true)

    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view6.floors}
          teamCounts={view6.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    for (let frame = 0; frame < 10; frame += 1) {
      const updated = withMemberStatus(view6, 'sample-r06', frame % 2 === 0 ? 'failed' : 'running')
      rerender(
        <TooltipProvider>
          <TowerViewport
            floors={updated.floors}
            teamCounts={updated.counts}
            scene={noopScene}
            theme="light"
            animate
            selectedMemberId={null}
            onSelectMember={() => {}}
            onSelectEmptySeat={() => {}}
            onSelectCommanderBoard={() => {}}
          />
        </TooltipProvider>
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
    const { rerender } = renderViewport(view5, true)

    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view6.floors}
          teamCounts={view6.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    expect(floorSlotHeight(2)).toBe(0)

    // Contract back to 5 before rAF settles
    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view5.floors}
          teamCounts={view5.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 100)
    })

    const liveFloors = document.querySelectorAll('[data-tower-floor]')
    expect(liveFloors.length).toBe(2)
    expect(document.querySelector('[data-tower-contracting-floor]')).toBeNull()
    expect(floorSlotHeight(2)).toBe(320) // 2F commander
    expect(floorSlotHeight(1)).toBe(320) // 1F regular
    expect(document.querySelector('[data-tower-highlight="arrival"]')).toBeNull()
  })

  it('converges 6->5 contraction cleanly across a view update and settles immediately on Pause', () => {
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const { rerender } = renderViewport(view6, true)

    // Contract 6 -> 5 with animate=true
    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view5.floors}
          teamCounts={view5.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    expect(document.querySelector('[data-tower-contracting-floor="2"]')).toBeTruthy()
    expect(document.querySelectorAll('[data-tower-floor]').length).toBe(2)

    // Interrupt contraction with a status view update on 1F
    const view5Updated = withMemberStatus(view5, 'sample-r01', 'failed')
    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view5Updated.floors}
          teamCounts={view5Updated.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    act(() => {
      vi.advanceTimersByTime(FLOOR_EXPANSION_DURATION_MS + 50)
    })
    expect(document.querySelector('[data-tower-contracting-floor]')).toBeNull()

    // Now test Pause settling contraction immediately
    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view6.floors}
          teamCounts={view6.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    act(() => {
      vi.advanceTimersByTime(64)
    })
    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view5.floors}
          teamCounts={view5.counts}
          scene={noopScene}
          theme="light"
          animate
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    expect(document.querySelector('[data-tower-contracting-floor="2"]')).toBeTruthy()

    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={view5.floors}
          teamCounts={view5.counts}
          scene={noopScene}
          theme="light"
          animate={false}
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    expect(document.querySelector('[data-tower-contracting-floor]')).toBeNull()
  })
})
