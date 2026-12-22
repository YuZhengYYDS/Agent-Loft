// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { Dialog } from '@/components/ui/dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type { SceneCue, SceneOptions, TowerSceneModule } from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import type { TowerView } from '../tower-view-contract'
import { TowerShell } from './TowerShell'
import { resetTowerPreferencesCacheForTests } from './tower-preferences'

function setDocumentVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

type CueCall = { floor: number; seat: number | 'commander'; cue: SceneCue }

function createVisibilityTestScene() {
  const cueCalls: CueCall[] = []
  const courierUpdates: SceneOptions[] = []
  const sendResolvers: (() => void)[] = []
  const constructionResolvers: (() => void)[] = []
  const sendSpy = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        sendResolvers.push(resolve)
      })
  )
  const playConstructionSpy = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        constructionResolvers.push(resolve)
      })
  )

  const scene: TowerSceneModule = {
    ...towerScene,
    pickPixelScale: () => 2,
    mountFloor: (_canvas, initialScene) => ({
      update: () => {},
      setVisible: () => {},
      playConstruction: initialScene.floor === 2 ? playConstructionSpy : () => Promise.resolve(),
      playArrival: () => Promise.resolve(),
      playCue: (seat, cue) => {
        cueCalls.push({ floor: initialScene.floor, seat, cue })
      },
      destroy: () => {}
    }),
    mountRoof: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
    mountGround: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
    mountCourierLayer: () => ({
      send: sendSpy,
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
    sendSpy,
    playConstructionSpy,
    sendResolvers,
    constructionResolvers
  }
}

function makeDispatchEvent(id: string): TowerCollabEvent {
  return {
    id,
    kind: 'dispatch',
    at: Date.now(),
    fromMemberId: SAMPLE_TOWER_MEMBER_IDS.helium,
    toMemberId: SAMPLE_TOWER_MEMBER_IDS.opus,
    title: 'Review layout',
    evidence: 'orchestration-message'
  }
}

function shellElement(
  view: TowerView,
  scene: TowerSceneModule,
  subscribeCollab: (listener: (event: TowerCollabEvent) => void) => () => void
) {
  return (
    <TooltipProvider>
      <Dialog open onOpenChange={() => {}}>
        <TowerShell
          view={view}
          actions={sampleTowerActions()}
          scene={scene}
          people={pixelPeople}
          subscribeCollab={subscribeCollab}
          onLeave={() => {}}
          initialSelection={SAMPLE_TOWER_MEMBER_IDS.commander}
        />
      </Dialog>
    </TooltipProvider>
  )
}

describe('TowerShell hidden document visibility semantics', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetTowerPreferencesCacheForTests()
    setDocumentVisibility('visible')
  })

  afterEach(() => {
    setDocumentVisibility('visible')
    cleanup()
  })

  it('suppresses collab cues/courier and playConstruction while hidden, does not replay on return, and plays new visible events', async () => {
    setDocumentVisibility('hidden')
    const listeners = new Set<(event: TowerCollabEvent) => void>()
    const subscribeCollab = (listener: (event: TowerCollabEvent) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }

    const { scene, cueCalls, sendSpy, playConstructionSpy, sendResolvers } =
      createVisibilityTestScene()
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })

    const { rerender } = render(shellElement(view5, scene, subscribeCollab))

    // Hidden: fresh collab event must NOT call playCue or courier.send
    act(() => {
      for (const listener of listeners) {
        listener(makeDispatchEvent('evt-hidden-1'))
      }
    })
    expect(cueCalls).toEqual([])
    expect(sendSpy).not.toHaveBeenCalled()

    // Hidden: 5 -> 6 expansion lands at final state immediately without playConstruction()
    rerender(shellElement(view6, scene, subscribeCollab))
    const floor2 = document.querySelector<HTMLElement>('[data-tower-floor="2"]')
    expect(Number.parseFloat(floor2?.style.height ?? '-1')).toBe(320)
    expect(playConstructionSpy).not.toHaveBeenCalled()

    // Return to visible: events received while hidden must NOT replay
    act(() => {
      setDocumentVisibility('visible')
    })
    expect(cueCalls).toEqual([])
    expect(sendSpy).not.toHaveBeenCalled()
    expect(playConstructionSpy).not.toHaveBeenCalled()

    // Brand-new event after returning to visible plays normally (takeoff -> flight -> landing)
    act(() => {
      for (const listener of listeners) {
        listener(makeDispatchEvent('evt-visible-after'))
      }
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])

    await act(async () => {
      sendResolvers.pop()?.()
      await Promise.resolve()
    })
    expect(cueCalls).toEqual([
      { floor: 1, seat: 0, cue: 'letter-out' },
      { floor: 1, seat: 2, cue: 'letter-in' }
    ])
  })

  it('ends mid-flight courier and expansion immediately on visible -> hidden and never resumes cancelled flight on return', async () => {
    const listeners = new Set<(event: TowerCollabEvent) => void>()
    const subscribeCollab = (listener: (event: TowerCollabEvent) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }

    const { scene, cueCalls, courierUpdates, sendSpy, playConstructionSpy, sendResolvers } =
      createVisibilityTestScene()
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })

    const { rerender } = render(shellElement(view5, scene, subscribeCollab))

    // Start both a collab flight and a 5 -> 6 expansion while visible
    act(() => {
      for (const listener of listeners) {
        listener(makeDispatchEvent('evt-midflight'))
      }
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])

    rerender(shellElement(view6, scene, subscribeCollab))
    expect(playConstructionSpy).toHaveBeenCalledTimes(1)
    const floor2 = document.querySelector<HTMLElement>('[data-tower-floor="2"]')
    expect(Number.parseFloat(floor2?.style.height ?? '-1')).toBe(0)

    // Hide document mid-flight: courier layer immediately gets animate=false and expansion settles to 320px with visible plates
    act(() => {
      setDocumentVisibility('hidden')
    })
    expect(courierUpdates.at(-1)?.animate).toBe(false)
    expect(Number.parseFloat(floor2?.style.height ?? '-1')).toBe(320)
    const plates = [
      ...document.querySelectorAll<HTMLElement>('[data-tower-floor="2"] .tower-plate')
    ]
    expect(plates.every((p) => p.dataset.towerPlateHidden === undefined)).toBe(true)

    // Return to visible BEFORE original courier promise resolves: cancelled flight MUST remain dead (no landing cue)
    act(() => {
      setDocumentVisibility('visible')
    })
    expect(courierUpdates.at(-1)?.animate).toBe(true)

    await act(async () => {
      sendResolvers.pop()?.()
      await Promise.resolve()
    })
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])
  })
})
