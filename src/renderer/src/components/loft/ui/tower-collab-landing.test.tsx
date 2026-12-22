// @vitest-environment happy-dom
import { createRef } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type { SceneCue, SceneOptions, TowerSceneModule } from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerView } from '../tower-sample-view'
import type { TowerView } from '../tower-view-contract'
import { TowerViewport, type TowerViewportHandle } from './TowerViewport'

afterEach(() => {
  cleanup()
})

type CueCall = { floor: number; seat: number | 'commander'; cue: SceneCue }

function createControlledFlightScene() {
  const cueCalls: CueCall[] = []
  const courierUpdates: SceneOptions[] = []
  let resolveFlight: (() => void) | null = null

  const scene: TowerSceneModule = {
    ...towerScene,
    pickPixelScale: () => 2,
    mountFloor: (_canvas, initialScene) => ({
      update: () => {},
      setVisible: () => {},
      playConstruction: () => Promise.resolve(),
      playArrival: () => Promise.resolve(),
      playCue: (seat, cue) => {
        cueCalls.push({ floor: initialScene.floor, seat, cue })
      },
      destroy: () => {}
    }),
    mountRoof: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
    mountGround: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
    mountCourierLayer: () => ({
      send: () =>
        new Promise<void>((resolve) => {
          resolveFlight = resolve
        }),
      update: (opts) => {
        courierUpdates.push(opts)
      },
      destroy: () => {}
    })
  }

  return {
    scene,
    cueCalls,
    courierUpdates,
    landFlight: async () => {
      await act(async () => {
        resolveFlight?.()
        await Promise.resolve()
      })
    }
  }
}

function swapSeatsOnFloor1(view: TowerView, seatA: number, seatB: number): TowerView {
  return {
    ...view,
    floors: view.floors.map((floor) => {
      if (floor.kind !== 'regular' || floor.floor !== 1) {
        return floor
      }
      const nextSeats = [...floor.seats]
      const a = nextSeats[seatA]
      const b = nextSeats[seatB]
      nextSeats[seatA] = b ? { ...b, seat: seatA as 0 | 1 | 2 | 3 | 4 } : null
      nextSeats[seatB] = a ? { ...a, seat: seatB as 0 | 1 | 2 | 3 | 4 } : null
      return { ...floor, seats: nextSeats }
    })
  }
}

function removeMemberFromFloors(view: TowerView, memberId: string): TowerView {
  return {
    ...view,
    members: view.members.filter((m) => m.memberId !== memberId),
    floors: view.floors.map((floor) =>
      floor.kind === 'commander'
        ? { ...floor, commander: floor.commander?.memberId === memberId ? null : floor.commander }
        : { ...floor, seats: floor.seats.map((m) => (m?.memberId === memberId ? null : m)) }
    )
  }
}

const dispatchEvent: TowerCollabEvent = {
  id: 'evt-flight-1',
  kind: 'dispatch',
  at: Date.now(),
  fromMemberId: SAMPLE_TOWER_MEMBER_IDS.helium, // 1F seat 0
  toMemberId: SAMPLE_TOWER_MEMBER_IDS.opus, // 1F seat 2
  title: 'Review layout',
  evidence: 'orchestration-message'
}

describe('TowerViewport collaboration landing re-validation and mid-flight toggle gate', () => {
  it('cancels landing cue when recipient swaps seats mid-flight so new occupant never gets the cue', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const memberMap = new Map(view.members.map((m) => [m.memberId, m]))
    const { scene, cueCalls, landFlight } = createControlledFlightScene()
    const viewportRef = createRef<TowerViewportHandle>()

    const { rerender } = render(
      <TooltipProvider>
        <TowerViewport
          ref={viewportRef}
          floors={view.floors}
          teamCounts={view.counts}
          scene={scene}
          theme="light"
          animate
          eventAnimations
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    viewportRef.current!.playCollabEvent(dispatchEvent, memberMap)
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])

    // Mid-flight: R02 (seat 2) and R03 (seat 3) swap seats
    const swapped = swapSeatsOnFloor1(view, 2, 3)
    rerender(
      <TooltipProvider>
        <TowerViewport
          ref={viewportRef}
          floors={swapped.floors}
          teamCounts={swapped.counts}
          scene={scene}
          theme="light"
          animate
          eventAnimations
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    await landFlight()
    // Landing cue is cancelled: R03 now at seat 2 MUST NOT receive R02's letter-in
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])
  })

  it('cancels landing cue when recipient is removed from office mid-flight', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const memberMap = new Map(view.members.map((m) => [m.memberId, m]))
    const { scene, cueCalls, landFlight } = createControlledFlightScene()
    const viewportRef = createRef<TowerViewportHandle>()

    const { rerender } = render(
      <TooltipProvider>
        <TowerViewport
          ref={viewportRef}
          floors={view.floors}
          teamCounts={view.counts}
          scene={scene}
          theme="light"
          animate
          eventAnimations
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    viewportRef.current!.playCollabEvent(dispatchEvent, memberMap)
    const removed = removeMemberFromFloors(view, SAMPLE_TOWER_MEMBER_IDS.opus)
    rerender(
      <TooltipProvider>
        <TowerViewport
          ref={viewportRef}
          floors={removed.floors}
          teamCounts={removed.counts}
          scene={scene}
          theme="light"
          animate
          eventAnimations
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    await landFlight()
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])
  })

  it.each([
    { label: 'eventAnimations disabled mid-flight', nextAnimate: true, nextEventAnimations: false },
    { label: 'animate paused mid-flight', nextAnimate: false, nextEventAnimations: true }
  ])('aborts landing cue when $label', async ({ nextAnimate, nextEventAnimations }) => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const memberMap = new Map(view.members.map((m) => [m.memberId, m]))
    const { scene, cueCalls, landFlight } = createControlledFlightScene()
    const viewportRef = createRef<TowerViewportHandle>()

    const { rerender } = render(
      <TooltipProvider>
        <TowerViewport
          ref={viewportRef}
          floors={view.floors}
          teamCounts={view.counts}
          scene={scene}
          theme="light"
          animate
          eventAnimations
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    viewportRef.current!.playCollabEvent(dispatchEvent, memberMap)
    rerender(
      <TooltipProvider>
        <TowerViewport
          ref={viewportRef}
          floors={view.floors}
          teamCounts={view.counts}
          scene={scene}
          theme="light"
          animate={nextAnimate}
          eventAnimations={nextEventAnimations}
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    await landFlight()
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])
  })

  it('immediately updates courier animate=false when eventAnimations turns OFF and keeps cancelled flight dead even if toggled back ON', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const memberMap = new Map(view.members.map((m) => [m.memberId, m]))
    const { scene, cueCalls, courierUpdates, landFlight } = createControlledFlightScene()
    const viewportRef = createRef<TowerViewportHandle>()

    const { rerender } = render(
      <TooltipProvider>
        <TowerViewport
          ref={viewportRef}
          floors={view.floors}
          teamCounts={view.counts}
          scene={scene}
          theme="light"
          animate
          eventAnimations
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    viewportRef.current!.playCollabEvent(dispatchEvent, memberMap)
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])

    // Turn eventAnimations OFF mid-flight: courier layer immediately receives animate: false
    rerender(
      <TooltipProvider>
        <TowerViewport
          ref={viewportRef}
          floors={view.floors}
          teamCounts={view.counts}
          scene={scene}
          theme="light"
          animate
          eventAnimations={false}
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    expect(courierUpdates.at(-1)?.animate).toBe(false)

    // Turn eventAnimations back ON before original promise resolves: old flight must STILL be cancelled
    rerender(
      <TooltipProvider>
        <TowerViewport
          ref={viewportRef}
          floors={view.floors}
          teamCounts={view.counts}
          scene={scene}
          theme="light"
          animate
          eventAnimations
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )
    expect(courierUpdates.at(-1)?.animate).toBe(true)

    await landFlight()
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])
  })
})
