// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pixelPeople } from '../../../lib/pixel-people/pixel-people'
import type { PixelPose } from '../../../lib/pixel-people/pixel-people-contract'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'
import { towerScene } from './tower-scene'
import type {
  CommanderFloorScene,
  FloorScene,
  FloorSceneHandle,
  RegularFloorScene,
  SceneOptions,
  ScenePerson
} from './tower-scene-contract'

const TICK_MS = 100

const ANIMATED_OPTIONS: SceneOptions = {
  theme: 'light',
  pixelScale: 1,
  devicePixelRatio: 1,
  animate: true
}

const PAUSED_OPTIONS: SceneOptions = {
  theme: 'light',
  pixelScale: 1,
  devicePixelRatio: 1,
  animate: false
}

function makePerson(memberId: string, status: TowerStatus): ScenePerson {
  return {
    memberId,
    person: { mascotId: 'L2', outfit: null },
    status,
    selected: false
  }
}

function makeRegularScene(seats: readonly (ScenePerson | null)[]): RegularFloorScene {
  return { kind: 'regular', floor: 1, seats }
}

function makeCommanderScene(commander: ScenePerson | null): CommanderFloorScene {
  return { kind: 'commander', floor: 2, commander, board: null }
}

function makeStub2dContext(): Record<string, unknown> {
  return {
    imageSmoothingEnabled: false,
    globalAlpha: 1,
    fillStyle: '#000000',
    clearRect: () => {},
    fillRect: () => {},
    drawImage: () => {},
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    rect: () => {},
    clip: () => {},
    translate: () => {},
    scale: () => {},
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h
    }),
    putImageData: () => {}
  }
}

describe('tower-scene completed member pose', () => {
  const originalGetContextDesc = Object.getOwnPropertyDescriptor(
    HTMLCanvasElement.prototype,
    'getContext'
  )
  const handles: FloorSceneHandle[] = []

  const mount = (scene: FloorScene, options: SceneOptions): FloorSceneHandle => {
    const canvas = document.createElement('canvas')
    const handle = towerScene.mountFloor(canvas, scene, options)
    handles.push(handle)
    return handle
  }

  beforeEach(() => {
    vi.useFakeTimers()
    const noopCtx = makeStub2dContext()
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: () => noopCtx
    })
  })

  afterEach(() => {
    for (const h of handles.splice(0)) {
      h.destroy()
    }
    vi.restoreAllMocks()
    if (originalGetContextDesc) {
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', originalGetContextDesc)
    }
    vi.useRealTimers()
  })

  it('draws settled idle base frame with green check bubble when animate is false (regular and commander)', () => {
    const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')
    const drawBubbleSpy = vi.spyOn(pixelPeople, 'drawBubble')

    mount(
      makeRegularScene([makePerson('m-done', 'completed'), null, null, null, null]),
      PAUSED_OPTIONS
    )
    expect(drawSeatedSpy).toHaveBeenCalledTimes(1)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
    expect(drawSeatedSpy.mock.calls[0]?.[3]).toBe(0)
    expect(drawBubbleSpy).toHaveBeenCalledTimes(1)
    expect(drawBubbleSpy.mock.calls[0]?.[1]).toBe('check')
    expect(drawBubbleSpy.mock.calls[0]?.[2]).toBe(0)

    drawSeatedSpy.mockClear()
    drawBubbleSpy.mockClear()

    mount(makeCommanderScene(makePerson('cmd-done', 'completed')), PAUSED_OPTIONS)
    expect(drawSeatedSpy).toHaveBeenCalledTimes(1)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
    expect(drawSeatedSpy.mock.calls[0]?.[3]).toBe(0)
    expect(drawSeatedSpy.mock.calls[0]?.[4]).toBe('front')
    expect(drawBubbleSpy).toHaveBeenCalledTimes(1)
    expect(drawBubbleSpy.mock.calls[0]?.[1]).toBe('check')
    expect(drawBubbleSpy.mock.calls[0]?.[2]).toBe(0)
  })

  it.each<[string, (status: TowerStatus) => FloorScene]>([
    [
      'regular seat',
      (status) => makeRegularScene([makePerson('m-1', status), null, null, null, null])
    ],
    ['commander seat', (status) => makeCommanderScene(makePerson('cmd-1', status))]
  ])(
    'cheers for ticks 0..29 and settles to idle at tick 30 when animate is true (%s)',
    (_label, buildScene) => {
      const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')
      const drawBubbleSpy = vi.spyOn(pixelPeople, 'drawBubble')

      const handle = mount(buildScene('running'), ANIMATED_OPTIONS)
      vi.advanceTimersByTime(5 * TICK_MS)

      drawSeatedSpy.mockClear()
      drawBubbleSpy.mockClear()
      handle.update(buildScene('completed'), ANIMATED_OPTIONS)

      // Tick 0 of completion: immediate cheer + check bubble.
      expect(drawSeatedSpy).toHaveBeenCalledTimes(1)
      expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('cheer')
      expect(drawBubbleSpy.mock.calls[0]?.[1]).toBe('check')

      // Ticks 1..29: stays in cheer pose.
      for (let elapsed = 1; elapsed < 30; elapsed++) {
        drawSeatedSpy.mockClear()
        drawBubbleSpy.mockClear()
        vi.advanceTimersByTime(TICK_MS)
        expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('cheer')
        expect(drawBubbleSpy.mock.calls[0]?.[1]).toBe('check')
      }

      // Tick 30+: settles to idle while keeping green check bubble.
      for (let extra = 0; extra < 5; extra++) {
        drawSeatedSpy.mockClear()
        drawBubbleSpy.mockClear()
        vi.advanceTimersByTime(TICK_MS)
        expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
        expect(drawBubbleSpy.mock.calls[0]?.[1]).toBe('check')
      }
    }
  )

  it.each<[string, (status: TowerStatus) => FloorScene]>([
    [
      'regular seat',
      (status) => makeRegularScene([makePerson('m-p', status), null, null, null, null])
    ],
    ['commander seat', (status) => makeCommanderScene(makePerson('cmd-p', status))]
  ])(
    'never replays cheer when transitioning to completed while paused and later resuming (%s)',
    (_label, buildScene) => {
      const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')
      const drawBubbleSpy = vi.spyOn(pixelPeople, 'drawBubble')

      const handle = mount(buildScene('running'), ANIMATED_OPTIONS)
      handle.update(buildScene('running'), PAUSED_OPTIONS)

      drawSeatedSpy.mockClear()
      drawBubbleSpy.mockClear()
      handle.update(buildScene('completed'), PAUSED_OPTIONS)
      expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
      expect(drawSeatedSpy.mock.calls[0]?.[3]).toBe(0)
      expect(drawBubbleSpy.mock.calls[0]?.[1]).toBe('check')

      // Resuming animation must stay settled on the immediate frame and all subsequent ticks.
      drawSeatedSpy.mockClear()
      drawBubbleSpy.mockClear()
      handle.update(buildScene('completed'), ANIMATED_OPTIONS)
      expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
      expect(drawBubbleSpy.mock.calls[0]?.[1]).toBe('check')

      for (let t = 0; t < 35; t++) {
        drawSeatedSpy.mockClear()
        vi.advanceTimersByTime(TICK_MS)
        expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
      }
    }
  )

  it('never cheers after initial paused mount with completed members and later switching animate to true', () => {
    const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')

    const regScene = makeRegularScene([makePerson('m-init', 'completed'), null, null, null, null])
    const regHandle = mount(regScene, PAUSED_OPTIONS)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')

    drawSeatedSpy.mockClear()
    regHandle.update(regScene, ANIMATED_OPTIONS)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')

    for (let t = 0; t < 10; t++) {
      drawSeatedSpy.mockClear()
      vi.advanceTimersByTime(TICK_MS)
      expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
    }
  })

  it('celebrates normally when leaving completed and re-entering completed while animate is true', () => {
    const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')

    const completedScene = makeRegularScene([
      makePerson('m-cycle', 'completed'),
      null,
      null,
      null,
      null
    ])
    const runningScene = makeRegularScene([
      makePerson('m-cycle', 'running'),
      null,
      null,
      null,
      null
    ])

    // Start paused as completed (settled sentinel), then resume -> stays idle.
    const handle = mount(completedScene, PAUSED_OPTIONS)
    drawSeatedSpy.mockClear()
    handle.update(completedScene, ANIMATED_OPTIONS)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')

    // Leave completed -> running clears the settled tracking.
    drawSeatedSpy.mockClear()
    handle.update(runningScene, ANIMATED_OPTIONS)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('typing')
    vi.advanceTimersByTime(3 * TICK_MS)

    // Re-enter completed while animated -> cheers for ticks 0..29, then settles at tick 30.
    drawSeatedSpy.mockClear()
    handle.update(completedScene, ANIMATED_OPTIONS)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('cheer')

    vi.advanceTimersByTime(29 * TICK_MS)
    expect(drawSeatedSpy.mock.calls.at(-1)?.[2]).toBe('cheer')

    drawSeatedSpy.mockClear()
    vi.advanceTimersByTime(TICK_MS)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
  })

  it('settles immediately when paused mid-cheer and stays settled on resume', () => {
    const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')
    const runningScene = makeRegularScene([makePerson('m-mid', 'running'), null, null, null, null])
    const completedScene = makeRegularScene([
      makePerson('m-mid', 'completed'),
      null,
      null,
      null,
      null
    ])

    const handle = mount(runningScene, ANIMATED_OPTIONS)
    handle.update(completedScene, ANIMATED_OPTIONS)
    vi.advanceTimersByTime(5 * TICK_MS)
    expect(drawSeatedSpy.mock.calls.at(-1)?.[2]).toBe('cheer')

    drawSeatedSpy.mockClear()
    handle.update(completedScene, PAUSED_OPTIONS)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
    expect(drawSeatedSpy.mock.calls[0]?.[3]).toBe(0)

    drawSeatedSpy.mockClear()
    handle.update(completedScene, ANIMATED_OPTIONS)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
    vi.advanceTimersByTime(5 * TICK_MS)
    expect(drawSeatedSpy.mock.calls.at(-1)?.[2]).toBe('idle')
  })

  it('leaves static poses of all non-completed statuses unchanged when animate is false', () => {
    const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')
    const cases: readonly [TowerStatus, PixelPose][] = [
      ['idle', 'idle'],
      ['running', 'typing'],
      ['thinking', 'thinking'],
      ['waiting', 'waiting'],
      ['needs-input', 'raise-hand'],
      ['reviewing', 'reading'],
      ['failed', 'slump'],
      ['cancelled', 'stopped'],
      ['offline', 'away']
    ]

    for (const [status, expectedPose] of cases) {
      drawSeatedSpy.mockClear()
      mount(
        makeRegularScene([makePerson(`m-${status}`, status), null, null, null, null]),
        PAUSED_OPTIONS
      )
      expect(drawSeatedSpy).toHaveBeenCalledTimes(1)
      expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe(expectedPose)
      expect(drawSeatedSpy.mock.calls[0]?.[3]).toBe(0)
    }
  })

  it('mounts already-completed members as idle without re-cheering once clock >= 30, while live running->completed updates still cheer for 30 ticks', () => {
    const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')

    // Advance the shared clock past 30 ticks before mounting a new floor.
    const ticker = mount(makeRegularScene([null, null, null, null, null]), ANIMATED_OPTIONS)
    vi.advanceTimersByTime(35 * TICK_MS)
    ticker.destroy()

    // Remounting with an already-completed member renders idle immediately (no 1-frame cheer flash) and stays idle.
    drawSeatedSpy.mockClear()
    const handle = mount(
      makeRegularScene([
        makePerson('m-already-done', 'completed'),
        makePerson('m-working', 'running'),
        null,
        null,
        null
      ]),
      ANIMATED_OPTIONS
    )
    expect(drawSeatedSpy).toHaveBeenCalledTimes(2)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
    expect(drawSeatedSpy.mock.calls[1]?.[2]).toBe('typing')

    drawSeatedSpy.mockClear()
    vi.advanceTimersByTime(3 * TICK_MS)
    expect(drawSeatedSpy.mock.calls.at(-2)?.[2]).toBe('idle')

    // Transitioning working -> completed via update() on the same floor still cheers for ticks 0..29, then settles at tick 30.
    drawSeatedSpy.mockClear()
    handle.update(
      makeRegularScene([
        makePerson('m-already-done', 'completed'),
        makePerson('m-working', 'completed'),
        null,
        null,
        null
      ]),
      ANIMATED_OPTIONS
    )
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
    expect(drawSeatedSpy.mock.calls[1]?.[2]).toBe('cheer')

    vi.advanceTimersByTime(29 * TICK_MS)
    expect(drawSeatedSpy.mock.calls.at(-2)?.[2]).toBe('idle')
    expect(drawSeatedSpy.mock.calls.at(-1)?.[2]).toBe('cheer')

    drawSeatedSpy.mockClear()
    vi.advanceTimersByTime(TICK_MS)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('idle')
    expect(drawSeatedSpy.mock.calls[1]?.[2]).toBe('idle')
  })
})
