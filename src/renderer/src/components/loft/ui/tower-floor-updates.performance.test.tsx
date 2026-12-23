// @vitest-environment happy-dom
// Perf contract guarding P01 floor isolation regression reported on b5aed78 (lpt/neon4-ui-fixes):
// changing 1 member's state must only update that member's floor, never remount/redraw off-screen floors
// (22F-19F) or redraw unchanged sibling regular floors (2F-5F) when view.counts changes.
import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'
import type { TowerSceneModule } from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerView } from '../tower-sample-view'
import type { TowerFloorView, TowerView } from '../tower-view-contract'
import { TowerViewport } from './TowerViewport'

class ControlledIntersectionObserver implements IntersectionObserver {
  static instances: ControlledIntersectionObserver[] = []
  readonly root: Element | Document | null = null
  readonly rootMargin: string
  readonly scrollMargin = '0px'
  readonly thresholds: readonly number[] = [0]
  readonly callback: IntersectionObserverCallback
  readonly targets = new Set<Element>()

  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    this.callback = callback
    this.rootMargin = options?.rootMargin ?? '0px'
    ControlledIntersectionObserver.instances.push(this)
  }

  observe(target: Element): void {
    this.targets.add(target)
  }

  unobserve(target: Element): void {
    this.targets.delete(target)
  }

  disconnect(): void {
    this.targets.clear()
  }

  takeRecords(): IntersectionObserverEntry[] {
    return []
  }

  emitIntersecting(visibleFloors: ReadonlySet<number>): void {
    const emptyRect = new DOMRectReadOnly(0, 0, 0, 0)
    const entries: IntersectionObserverEntry[] = [...this.targets].map((target) => {
      const floorNum = Number(target.getAttribute('data-tower-floor'))
      const isIntersecting = visibleFloors.has(floorNum)
      return {
        boundingClientRect: emptyRect,
        intersectionRatio: isIntersecting ? 1 : 0,
        intersectionRect: emptyRect,
        isIntersecting,
        rootBounds: null,
        target,
        time: 0
      }
    })
    this.callback(entries, this)
  }
}

function updateR01StructurallyShared(
  prev: TowerView,
  nextStatus: TowerStatus,
  nextWorkingCount: number
): TowerView {
  const nextFloors: TowerFloorView[] = prev.floors.map((floor) => {
    if (floor.kind !== 'regular' || floor.floor !== 1) {
      // Structural sharing: untouched floors keep exact same object reference (matching reuseEqualJson).
      return floor
    }
    return {
      ...floor,
      seats: floor.seats.map((member) =>
        member && member.memberId === SAMPLE_TOWER_MEMBER_IDS.helium
          ? { ...member, status: nextStatus }
          : member
      )
    }
  })
  return {
    ...prev,
    floors: nextFloors,
    counts:
      nextWorkingCount === prev.counts.working
        ? prev.counts
        : { ...prev.counts, working: nextWorkingCount }
  }
}

const originalIntersectionObserver = globalThis.IntersectionObserver

afterEach(() => {
  cleanup()
  ControlledIntersectionObserver.instances = []
  globalThis.IntersectionObserver = originalIntersectionObserver
})

describe('TowerViewport P01 floor update and virtualization isolation contract', () => {
  it('never remounts off-screen floors (22F-19F) or redraws other floors across 15 R01 updates and count changes', () => {
    globalThis.IntersectionObserver = ControlledIntersectionObserver

    const mountCounts = new Map<number, number>()
    const updateCounts = new Map<number, number>()
    const visibilityHistory = new Map<number, boolean[]>()
    const countingScene: TowerSceneModule = {
      ...towerScene,
      pickPixelScale: () => 2,
      mountFloor: (_canvas, initialScene) => {
        const floorNum = initialScene.floor
        mountCounts.set(floorNum, (mountCounts.get(floorNum) ?? 0) + 1)
        return {
          update: () => {
            updateCounts.set(floorNum, (updateCounts.get(floorNum) ?? 0) + 1)
          },
          setVisible: (vis) => {
            const list = visibilityHistory.get(floorNum) ?? []
            list.push(vis)
            visibilityHistory.set(floorNum, list)
          },
          playConstruction: () => Promise.resolve(),
          playArrival: () => Promise.resolve(),
          playCue: () => {},
          destroy: () => {}
        }
      },
      mountRoof: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
      mountGround: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
      mountCourierLayer: () => ({
        send: () => Promise.resolve(),
        update: () => {},
        destroy: () => {}
      })
    }

    let currentView = sampleTowerView({ regular: 101, language: 'en' })
    const { rerender } = render(
      <TooltipProvider>
        <TowerViewport
          floors={currentView.floors}
          teamCounts={currentView.counts}
          scene={countingScene}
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

    // Jump directly to bottom: mount buffer covers 1F-5F, while ONLY 1F-3F are strictly visible (4F-5F buffered off-screen)
    const mountWindow = new Set([1, 2, 3, 4, 5])
    const visibleWindow = new Set([1, 2, 3])
    act(() => {
      for (const observer of ControlledIntersectionObserver.instances) {
        observer.emitIntersecting(observer.rootMargin.includes('420') ? mountWindow : visibleWindow)
      }
    })

    // Buffered off-screen floors 4F and 5F MUST receive setVisible(false) immediately upon mount and stay false
    expect(visibilityHistory.get(4)?.at(0)).toBe(false)
    expect(visibilityHistory.get(4)?.at(-1)).toBe(false)
    expect(visibilityHistory.get(5)?.at(0)).toBe(false)
    expect(visibilityHistory.get(5)?.at(-1)).toBe(false)
    // Strictly visible bottom floors 1F-3F are visible
    expect(visibilityHistory.get(1)?.at(-1)).toBe(true)
    expect(visibilityHistory.get(2)?.at(-1)).toBe(true)
    expect(visibilityHistory.get(3)?.at(-1)).toBe(true)

    // Reset counters after initial jump-scroll settle
    mountCounts.clear()
    updateCounts.clear()

    // 1. 15 consecutive status changes on R01 (1F) with working count unchanged (running <-> thinking)
    for (let i = 0; i < 15; i += 1) {
      const nextStatus: TowerStatus = i % 2 === 0 ? 'thinking' : 'running'
      currentView = updateR01StructurallyShared(currentView, nextStatus, currentView.counts.working)
      rerender(
        <TooltipProvider>
          <TowerViewport
            floors={currentView.floors}
            teamCounts={currentView.counts}
            scene={countingScene}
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
    }

    expect(updateCounts.get(1)).toBe(15)
    for (let f = 2; f <= 22; f += 1) {
      expect(mountCounts.get(f) ?? 0).toBe(0)
      expect(updateCounts.get(f) ?? 0).toBe(0)
    }
    expect(mountCounts.get(1) ?? 0).toBe(0)

    // 2. Status change on R01 (1F) that ALSO changes view.counts.working (running -> idle)
    mountCounts.clear()
    updateCounts.clear()
    currentView = updateR01StructurallyShared(currentView, 'idle', currentView.counts.working - 1)
    rerender(
      <TooltipProvider>
        <TowerViewport
          floors={currentView.floors}
          teamCounts={currentView.counts}
          scene={countingScene}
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

    // Only 1F updates; visible regular floors 2F-5F and off-screen 6F-22F have 0 mounts and 0 updates
    expect(updateCounts.get(1)).toBe(1)
    for (let f = 2; f <= 22; f += 1) {
      expect(mountCounts.get(f) ?? 0).toBe(0)
      expect(updateCounts.get(f) ?? 0).toBe(0)
    }
  })
})
