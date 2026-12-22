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

const ORIGINAL_WINDOW_API_DESCRIPTOR = Object.getOwnPropertyDescriptor(window, 'api')

function setDocumentVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

function restoreWindowApi(): void {
  if (ORIGINAL_WINDOW_API_DESCRIPTOR) {
    Object.defineProperty(window, 'api', ORIGINAL_WINDOW_API_DESCRIPTOR)
  } else {
    Reflect.deleteProperty(window, 'api')
  }
}

function installNativeWindowBridge(initialShown = true) {
  let nativeShown = initialShown
  const listeners = new Set<(shown: boolean) => void>()
  const isWindowShown = vi.fn(() => Promise.resolve(nativeShown))
  const onWindowShownChanged = vi.fn((callback: (shown: boolean) => void) => {
    listeners.add(callback)
    return () => {
      listeners.delete(callback)
    }
  })

  Object.defineProperty(window, 'api', {
    configurable: true,
    writable: true,
    value: {
      ui: {
        isWindowShown,
        onWindowShownChanged
      }
    }
  })

  return {
    listeners,
    isWindowShown,
    onWindowShownChanged,
    setNativeShown(shown: boolean) {
      nativeShown = shown
    },
    emitShownChanged(shown: boolean) {
      nativeShown = shown
      for (const listener of Array.from(listeners)) {
        listener(shown)
      }
    }
  }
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
    mountCourierLayer: (_canvas, initialOptions) => {
      courierUpdates.push(initialOptions)
      return {
        send: sendSpy,
        update: (opts) => {
          courierUpdates.push(opts)
        },
        destroy: () => {}
      }
    }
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

function createCollabBus() {
  const listeners = new Set<(event: TowerCollabEvent) => void>()
  return {
    subscribe: (listener: (event: TowerCollabEvent) => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    emit: (event: TowerCollabEvent) => {
      for (const listener of listeners) {
        listener(event)
      }
    }
  }
}

describe('TowerShell hidden document visibility semantics', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetTowerPreferencesCacheForTests()
    setDocumentVisibility('visible')
    restoreWindowApi()
  })

  afterEach(() => {
    vi.useRealTimers()
    setDocumentVisibility('visible')
    restoreWindowApi()
    cleanup()
  })

  it('suppresses collab cues/courier and playConstruction while hidden, does not replay on return, and plays new visible events', async () => {
    setDocumentVisibility('hidden')
    const bus = createCollabBus()
    const { scene, cueCalls, sendSpy, playConstructionSpy, sendResolvers } =
      createVisibilityTestScene()
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })

    const { rerender } = render(shellElement(view5, scene, bus.subscribe))

    // Hidden: fresh collab event must NOT call playCue or courier.send
    act(() => {
      bus.emit(makeDispatchEvent('evt-hidden-1'))
    })
    expect(cueCalls).toEqual([])
    expect(sendSpy).not.toHaveBeenCalled()

    // Hidden: 5 -> 6 expansion lands at final state immediately without playConstruction()
    rerender(shellElement(view6, scene, bus.subscribe))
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
      bus.emit(makeDispatchEvent('evt-visible-after'))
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
    const bus = createCollabBus()
    const { scene, cueCalls, courierUpdates, sendSpy, playConstructionSpy, sendResolvers } =
      createVisibilityTestScene()
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })

    const { rerender } = render(shellElement(view5, scene, bus.subscribe))

    // Start both a collab flight and a 5 -> 6 expansion while visible
    act(() => {
      bus.emit(makeDispatchEvent('evt-midflight'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])

    rerender(shellElement(view6, scene, bus.subscribe))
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

describe('TowerShell native window minimize/hide visibility semantics', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetTowerPreferencesCacheForTests()
    setDocumentVisibility('visible')
    restoreWindowApi()
  })

  afterEach(() => {
    vi.useRealTimers()
    setDocumentVisibility('visible')
    restoreWindowApi()
    cleanup()
  })

  it('stops mid-flight animation on onWindowShownChanged(false), suppresses events while minimized, and resumes on slow onWindowShownChanged(true) without replay', async () => {
    const bridge = installNativeWindowBridge(true)
    const bus = createCollabBus()
    const { scene, cueCalls, courierUpdates, sendSpy, playConstructionSpy, sendResolvers } =
      createVisibilityTestScene()
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const view6 = sampleTowerView({ regular: 6, language: 'en' })

    const { rerender } = render(shellElement(view5, scene, bus.subscribe))

    // Start a flight while visible
    act(() => {
      bus.emit(makeDispatchEvent('evt-before-minimize'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])

    // Native minimize while document.visibilityState stays 'visible'
    act(() => {
      bridge.emitShownChanged(false)
    })
    expect(document.visibilityState).toBe('visible')
    expect(courierUpdates.at(-1)?.animate).toBe(false)

    // Events & 5 -> 6 expansion during minimize do not animate
    act(() => {
      bus.emit(makeDispatchEvent('evt-while-minimized'))
    })
    rerender(shellElement(view6, scene, bus.subscribe))
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(playConstructionSpy).not.toHaveBeenCalled()
    expect(
      Number.parseFloat(
        document.querySelector<HTMLElement>('[data-tower-floor="2"]')?.style.height ?? '-1'
      )
    ).toBe(320)

    // Slow native restore emits onWindowShownChanged(true)
    act(() => {
      bridge.emitShownChanged(true)
    })
    expect(courierUpdates.at(-1)?.animate).toBe(true)

    // Old in-flight courier resolving after restore must NOT play landing cue; minimized event must NOT replay
    await act(async () => {
      sendResolvers.pop()?.()
      await Promise.resolve()
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])

    // New event after slow restore plays normally
    act(() => {
      bus.emit(makeDispatchEvent('evt-after-slow-restore'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(2)
    expect(cueCalls).toEqual([
      { floor: 1, seat: 0, cue: 'letter-out' },
      { floor: 1, seat: 0, cue: 'letter-out' }
    ])
  })

  it('recovers from fast restore without onWindowShownChanged(true) via focus, user input, and low-frequency fallback recheck', async () => {
    vi.useFakeTimers()
    const bridge = installNativeWindowBridge(true)
    const bus = createCollabBus()
    const { scene, courierUpdates, sendSpy } = createVisibilityTestScene()
    const view = sampleTowerView({ regular: 5, language: 'en' })

    render(shellElement(view, scene, bus.subscribe))

    // Case 1: fast restore recovered via window focus (no onWindowShownChanged(true))
    act(() => {
      bridge.emitShownChanged(false)
    })
    expect(courierUpdates.at(-1)?.animate).toBe(false)

    bridge.setNativeShown(true)
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      await Promise.resolve()
    })
    expect(courierUpdates.at(-1)?.animate).toBe(true)

    act(() => {
      bus.emit(makeDispatchEvent('evt-after-focus-restore'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)

    // Case 2: fast restore recovered via user input (pointerdown) without onWindowShownChanged(true)
    act(() => {
      bridge.emitShownChanged(false)
    })
    expect(courierUpdates.at(-1)?.animate).toBe(false)

    bridge.setNativeShown(true)
    await act(async () => {
      window.dispatchEvent(new Event('pointerdown'))
      await Promise.resolve()
    })
    expect(courierUpdates.at(-1)?.animate).toBe(true)

    act(() => {
      bus.emit(makeDispatchEvent('evt-after-input-restore'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(2)

    // Case 3: fast restore with NO focus/input/true-event recovers via low-frequency fallback timer (500ms)
    act(() => {
      bridge.emitShownChanged(false)
    })
    expect(courierUpdates.at(-1)?.animate).toBe(false)

    bridge.setNativeShown(true)
    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
    })
    expect(courierUpdates.at(-1)?.animate).toBe(true)

    act(() => {
      bus.emit(makeDispatchEvent('evt-after-timer-restore'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(3)
  })

  it('starts visible and animates normally in a background/never-shown window without calling isWindowShown() on mount', () => {
    const bridge = installNativeWindowBridge(false)
    const bus = createCollabBus()
    const { scene, cueCalls, courierUpdates, sendSpy } = createVisibilityTestScene()
    const view = sampleTowerView({ regular: 5, language: 'en' })

    render(shellElement(view, scene, bus.subscribe))

    expect(bridge.isWindowShown).not.toHaveBeenCalled()
    expect(courierUpdates.at(-1)?.animate).toBe(true)

    act(() => {
      bus.emit(makeDispatchEvent('evt-background-window'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])
  })

  it('cleans up native listeners and pending recheck timers when unmounted while minimized', async () => {
    vi.useFakeTimers()
    const bridge = installNativeWindowBridge(true)
    const bus = createCollabBus()
    const { scene } = createVisibilityTestScene()
    const view = sampleTowerView({ regular: 5, language: 'en' })

    const { unmount } = render(shellElement(view, scene, bus.subscribe))

    act(() => {
      bridge.emitShownChanged(false)
    })
    expect(bridge.listeners.size).toBeGreaterThan(0)

    unmount()
    expect(bridge.listeners.size).toBe(0)

    const callsBefore = bridge.isWindowShown.mock.calls.length
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('pointerdown'))
      window.dispatchEvent(new Event('keydown'))
      vi.advanceTimersByTime(5000)
      await Promise.resolve()
    })
    expect(bridge.isWindowShown).toHaveBeenCalledTimes(callsBefore)
  })

  it('handles a second minimize cleanly after recovering from fast restore via isWindowShown() without a true event', async () => {
    vi.useFakeTimers()
    const bridge = installNativeWindowBridge(true)
    const bus = createCollabBus()
    const { scene, cueCalls, courierUpdates, sendSpy, sendResolvers } = createVisibilityTestScene()
    const view = sampleTowerView({ regular: 5, language: 'en' })

    render(shellElement(view, scene, bus.subscribe))

    // 1st minimize -> fast restore recovered via isWindowShown() === true (no onWindowShownChanged(true))
    act(() => {
      bridge.emitShownChanged(false)
    })
    expect(courierUpdates.at(-1)?.animate).toBe(false)

    bridge.setNativeShown(true)
    await act(async () => {
      vi.advanceTimersByTime(500)
      await Promise.resolve()
    })
    expect(courierUpdates.at(-1)?.animate).toBe(true)

    // Start an in-flight courier after recovery
    act(() => {
      bus.emit(makeDispatchEvent('evt-between-minimizes'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])

    // 2nd minimize emits onWindowShownChanged(false) -> immediately stops animation & suppresses events
    act(() => {
      bridge.emitShownChanged(false)
    })
    expect(courierUpdates.at(-1)?.animate).toBe(false)

    act(() => {
      bus.emit(makeDispatchEvent('evt-during-second-minimize'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)

    // Old in-flight courier resolving while minimized must NOT fire landing cue
    await act(async () => {
      sendResolvers.pop()?.()
      await Promise.resolve()
    })
    expect(cueCalls).toEqual([{ floor: 1, seat: 0, cue: 'letter-out' }])
  })

  it('tears down recovery listeners and timers cleanly when reconciled onWindowShownChanged(true) arrives before pending isWindowShown() resolves', async () => {
    vi.useFakeTimers()
    const bridge = installNativeWindowBridge(true)
    const pendingProbes: ((shown: boolean) => void)[] = []
    bridge.isWindowShown.mockImplementation(
      () =>
        new Promise<boolean>((resolve) => {
          pendingProbes.push(resolve)
        })
    )

    const bus = createCollabBus()
    const { scene, courierUpdates, sendSpy } = createVisibilityTestScene()
    const view = sampleTowerView({ regular: 5, language: 'en' })

    render(shellElement(view, scene, bus.subscribe))

    // Minimize -> kick off an in-flight isWindowShown() probe via focus
    act(() => {
      bridge.emitShownChanged(false)
    })
    expect(courierUpdates.at(-1)?.animate).toBe(false)

    act(() => {
      window.dispatchEvent(new Event('focus'))
    })
    expect(bridge.isWindowShown).toHaveBeenCalledTimes(1)
    expect(pendingProbes).toHaveLength(1)

    // Before the pending probe resolves, main process emits reconciled onWindowShownChanged(true)
    const updatesBeforeTrue = courierUpdates.length
    act(() => {
      bridge.emitShownChanged(true)
    })
    expect(courierUpdates.at(-1)?.animate).toBe(true)
    expect(courierUpdates.length).toBe(updatesBeforeTrue + 1)

    // Late resolution of the old probe causes zero duplicate updates and schedules zero leaked timers
    await act(async () => {
      pendingProbes.pop()?.(true)
      await Promise.resolve()
    })
    expect(courierUpdates.length).toBe(updatesBeforeTrue + 1)

    // Recovery listeners and timers are fully torn down: wake signals and timers do NOT re-query isWindowShown()
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
      window.dispatchEvent(new Event('pointerdown'))
      window.dispatchEvent(new Event('keydown'))
      vi.advanceTimersByTime(5000)
      await Promise.resolve()
    })
    expect(bridge.isWindowShown).toHaveBeenCalledTimes(1)

    // New collab event plays normally
    act(() => {
      bus.emit(makeDispatchEvent('evt-after-reconciled-true'))
    })
    expect(sendSpy).toHaveBeenCalledTimes(1)
  })
})
