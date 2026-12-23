// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { towerScene } from './tower-scene'
import type {
  CommanderFloorScene,
  RegularFloorScene,
  SceneCue,
  SceneOptions,
  ScenePerson
} from './tower-scene-contract'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'

type DrawnRect = {
  readonly fillStyle: string
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

const ANIMATED_OPTIONS: SceneOptions = {
  theme: 'light',
  pixelScale: 1,
  devicePixelRatio: 1,
  animate: true
}

function makePerson(memberId: string, status: TowerStatus = 'running'): ScenePerson {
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

function makeStub2dContext(rects?: DrawnRect[]): Record<string, unknown> {
  let currentFill = ''
  return {
    imageSmoothingEnabled: false,
    globalAlpha: 1,
    get fillStyle(): string {
      return currentFill
    },
    set fillStyle(value: string) {
      currentFill = value
    },
    clearRect: () => {
      if (rects) {
        rects.length = 0
      }
    },
    fillRect: (x: number, y: number, w: number, h: number) => {
      rects?.push({ fillStyle: currentFill, x, y, w, h })
    },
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

function createRecordingCanvas(): { canvas: HTMLCanvasElement; rects: DrawnRect[] } {
  const rects: DrawnRect[] = []
  const stubCtx = makeStub2dContext(rects)
  const canvas = document.createElement('canvas')
  Object.defineProperty(canvas, 'getContext', { configurable: true, value: () => stubCtx })
  return { canvas, rects }
}

function hasHelpPillPixels(rects: readonly DrawnRect[]): boolean {
  return rects.some((r) => r.fillStyle === '#EAF6FF')
}

function hasLetterSealPixels(rects: readonly DrawnRect[]): boolean {
  return rects.some((r) => r.fillStyle === '#BE9CF0')
}

function hasCelebrateConfettiPixels(rects: readonly DrawnRect[]): boolean {
  return rects.some((r) => r.fillStyle === '#FA9F92')
}

describe('tower-scene cue occupant binding', () => {
  const originalGetContextDesc = Object.getOwnPropertyDescriptor(
    HTMLCanvasElement.prototype,
    'getContext'
  )

  beforeEach(() => {
    vi.useFakeTimers()
    const noopCtx = makeStub2dContext()
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: () => noopCtx
    })
  })

  afterEach(() => {
    if (originalGetContextDesc) {
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', originalGetContextDesc)
    }
    vi.useRealTimers()
  })

  it('clears active help, letter-in, and celebrate cues on a regular seat swap (member A -> member B)', () => {
    const cases: readonly [SceneCue, (rects: readonly DrawnRect[]) => boolean][] = [
      ['help', hasHelpPillPixels],
      ['letter-in', hasLetterSealPixels],
      ['celebrate', hasCelebrateConfettiPixels]
    ]

    for (const [cue, hasCuePixels] of cases) {
      const { canvas, rects } = createRecordingCanvas()
      const handle = towerScene.mountFloor(
        canvas,
        makeRegularScene([makePerson('member-a'), null, null, null, null]),
        ANIMATED_OPTIONS
      )

      handle.playCue(0, cue)
      expect(hasCuePixels(rects)).toBe(true)

      handle.update(
        makeRegularScene([makePerson('member-b'), null, null, null, null]),
        ANIMATED_OPTIONS
      )
      expect(hasCuePixels(rects)).toBe(false)

      vi.advanceTimersByTime(300)
      expect(hasCuePixels(rects)).toBe(false)
      handle.destroy()
    }
  })

  it('clears active cues when a regular seat becomes empty (member A -> null)', () => {
    const { canvas, rects } = createRecordingCanvas()
    const handle = towerScene.mountFloor(
      canvas,
      makeRegularScene([makePerson('member-a'), null, null, null, null]),
      ANIMATED_OPTIONS
    )

    handle.playCue(0, 'help')
    handle.playCue(0, 'letter-in')
    expect(hasHelpPillPixels(rects)).toBe(true)
    expect(hasLetterSealPixels(rects)).toBe(true)

    handle.update(makeRegularScene([null, null, null, null, null]), ANIMATED_OPTIONS)
    expect(hasHelpPillPixels(rects)).toBe(false)
    expect(hasLetterSealPixels(rects)).toBe(false)

    // Re-occupying the same seat later must not resurrect the cleared cue.
    handle.update(
      makeRegularScene([makePerson('member-a'), null, null, null, null]),
      ANIMATED_OPTIONS
    )
    vi.advanceTimersByTime(200)
    expect(hasHelpPillPixels(rects)).toBe(false)
    expect(hasLetterSealPixels(rects)).toBe(false)
    handle.destroy()
  })

  it('keeps active cues running on a regular seat when the same memberId changes status', () => {
    const { canvas, rects } = createRecordingCanvas()
    const handle = towerScene.mountFloor(
      canvas,
      makeRegularScene([makePerson('member-a', 'running'), null, null, null, null]),
      ANIMATED_OPTIONS
    )

    handle.playCue(0, 'help')
    handle.playCue(0, 'celebrate')
    expect(hasHelpPillPixels(rects)).toBe(true)
    expect(hasCelebrateConfettiPixels(rects)).toBe(true)

    handle.update(
      makeRegularScene([
        {
          memberId: 'member-a',
          person: { mascotId: 'L2', outfit: 'detective' },
          status: 'waiting',
          selected: true
        },
        null,
        null,
        null,
        null
      ]),
      ANIMATED_OPTIONS
    )
    expect(hasHelpPillPixels(rects)).toBe(true)
    expect(hasCelebrateConfettiPixels(rects)).toBe(true)

    vi.advanceTimersByTime(300)
    expect(hasHelpPillPixels(rects)).toBe(true)
    expect(hasCelebrateConfettiPixels(rects)).toBe(true)
    handle.destroy()
  })

  it('clears commander cues on swap or empty office, and keeps them on same-commander status change', () => {
    const { canvas, rects } = createRecordingCanvas()
    const handle = towerScene.mountFloor(
      canvas,
      makeCommanderScene(makePerson('cmd-a', 'running')),
      ANIMATED_OPTIONS
    )

    handle.playCue('commander', 'help')
    handle.playCue('commander', 'celebrate')
    expect(hasHelpPillPixels(rects)).toBe(true)
    expect(hasCelebrateConfettiPixels(rects)).toBe(true)

    handle.update(makeCommanderScene(makePerson('cmd-a', 'waiting')), ANIMATED_OPTIONS)
    expect(hasHelpPillPixels(rects)).toBe(true)
    expect(hasCelebrateConfettiPixels(rects)).toBe(true)

    handle.update(makeCommanderScene(makePerson('cmd-b', 'running')), ANIMATED_OPTIONS)
    expect(hasHelpPillPixels(rects)).toBe(false)
    expect(hasCelebrateConfettiPixels(rects)).toBe(false)

    handle.playCue('commander', 'help')
    expect(hasHelpPillPixels(rects)).toBe(true)
    handle.update(makeCommanderScene(null), ANIMATED_OPTIONS)
    expect(hasHelpPillPixels(rects)).toBe(false)

    vi.advanceTimersByTime(300)
    expect(hasHelpPillPixels(rects)).toBe(false)
    handle.destroy()
  })

  it('ignores playCue on empty regular or commander seats so later arrivals never inherit it', () => {
    const reg = createRecordingCanvas()
    const regHandle = towerScene.mountFloor(
      reg.canvas,
      makeRegularScene([null, null, null, null, null]),
      ANIMATED_OPTIONS
    )
    regHandle.playCue(0, 'help')
    regHandle.playCue(0, 'letter-in')
    expect(hasHelpPillPixels(reg.rects)).toBe(false)
    expect(hasLetterSealPixels(reg.rects)).toBe(false)

    regHandle.update(
      makeRegularScene([makePerson('member-new'), null, null, null, null]),
      ANIMATED_OPTIONS
    )
    vi.advanceTimersByTime(200)
    expect(hasHelpPillPixels(reg.rects)).toBe(false)
    expect(hasLetterSealPixels(reg.rects)).toBe(false)
    regHandle.destroy()

    const cmd = createRecordingCanvas()
    const cmdHandle = towerScene.mountFloor(cmd.canvas, makeCommanderScene(null), ANIMATED_OPTIONS)
    cmdHandle.playCue('commander', 'help')
    cmdHandle.playCue('commander', 'celebrate')
    expect(hasHelpPillPixels(cmd.rects)).toBe(false)
    expect(hasCelebrateConfettiPixels(cmd.rects)).toBe(false)

    cmdHandle.update(makeCommanderScene(makePerson('cmd-new')), ANIMATED_OPTIONS)
    vi.advanceTimersByTime(200)
    expect(hasHelpPillPixels(cmd.rects)).toBe(false)
    expect(hasCelebrateConfettiPixels(cmd.rects)).toBe(false)
    cmdHandle.destroy()
  })
})
