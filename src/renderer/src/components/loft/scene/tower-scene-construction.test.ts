// @vitest-environment happy-dom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { pixelPeople } from '../../../lib/pixel-people/pixel-people'
import { sizeCanvas } from './tower-scene-cache'
import { towerScene } from './tower-scene'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  type CommanderFloorScene,
  type FloorScene,
  type FloorSceneHandle,
  type RegularFloorScene
} from './tower-scene-contract'
import { MULTI_STATUS_COMMANDER, MULTI_STATUS_REGULAR } from './tower-scene-fixture-data'
import { CONSTRUCTION_TICKS } from './tower-scene-motion'

type Rect = { x: number; y: number; w: number; h: number }
type Surface = { w: number; h: number; data: Uint8ClampedArray }

const TICK_MS = 100
const CORNER_PROBES: readonly [number, number][] = [
  [4, 4],
  [TOWER_FLOOR_WIDTH - 5, 4],
  [4, TOWER_FLOOR_HEIGHT - 5],
  [TOWER_FLOOR_WIDTH - 5, TOWER_FLOOR_HEIGHT - 5],
  [12, 12],
  [TOWER_FLOOR_WIDTH - 13, 12],
  [12, TOWER_FLOOR_HEIGHT - 13],
  [TOWER_FLOOR_WIDTH - 13, TOWER_FLOOR_HEIGHT - 13]
]

function clipRect(a: Rect | null, b: Rect): Rect {
  if (!a) {
    return b
  }
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  return {
    x,
    y,
    w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x),
    h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y)
  }
}

function installBitmapCanvas2d(): {
  readAlpha: (canvas: HTMLCanvasElement, x: number, y: number) => number
  clearSurface: (canvas: HTMLCanvasElement) => void
  restore: () => void
} {
  const surfaces = new WeakMap<HTMLCanvasElement, Surface>()
  const origGetContext: unknown = Reflect.get(HTMLCanvasElement.prototype, 'getContext')

  const getSurface = (canvas: HTMLCanvasElement): Surface => {
    const w = Math.max(0, Math.floor(canvas.width))
    const h = Math.max(0, Math.floor(canvas.height))
    let s = surfaces.get(canvas)
    if (!s || s.w !== w || s.h !== h) {
      s = { w, h, data: new Uint8ClampedArray(w * h * 4) }
      surfaces.set(canvas, s)
    }
    return s
  }

  const makeCtx = (canvas: HTMLCanvasElement): Record<string, unknown> => {
    let clip: Rect | null = null
    let pathRect: Rect | null = null
    const stack: (Rect | null)[] = []
    const paint = (x: number, y: number, w: number, h: number, alpha: number): void => {
      const s = getSurface(canvas)
      const box = clipRect(clipRect(clip, { x: 0, y: 0, w: s.w, h: s.h }), {
        x: Math.floor(x),
        y: Math.floor(y),
        w: Math.ceil(w),
        h: Math.ceil(h)
      })
      for (let py = box.y; py < box.y + box.h; py++) {
        for (let px = box.x; px < box.x + box.w; px++) {
          s.data[(py * s.w + px) * 4 + 3] = alpha
        }
      }
    }

    return {
      canvas,
      fillStyle: '#000000',
      imageSmoothingEnabled: false,
      save: () => stack.push(clip ? { ...clip } : null),
      restore: () => {
        clip = stack.pop() ?? null
      },
      beginPath: () => {
        pathRect = null
      },
      rect: (x: number, y: number, w: number, h: number) => {
        pathRect = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }
      },
      clip: () => {
        clip = pathRect ? clipRect(clip, pathRect) : clip
      },
      translate: () => {},
      scale: () => {},
      clearRect: (x: number, y: number, w: number, h: number) => paint(x, y, w, h, 0),
      fillRect: (x: number, y: number, w: number, h: number) => paint(x, y, w, h, 255),
      drawImage: (source: HTMLCanvasElement, ...a: number[]) => {
        const src = surfaces.get(source)
        if (!src || !src.w || !src.h) {
          return
        }
        const dst = getSurface(canvas)
        const [sx, sy, sw, sh, dx, dy, dw, dh] =
          a.length >= 8
            ? a
            : a.length >= 4
              ? [0, 0, src.w, src.h, a[0], a[1], a[2], a[3]]
              : [0, 0, src.w, src.h, a[0] ?? 0, a[1] ?? 0, src.w, src.h]
        if (dw <= 0 || dh <= 0 || sw <= 0 || sh <= 0) {
          return
        }
        const box = clipRect(clipRect(clip, { x: 0, y: 0, w: dst.w, h: dst.h }), {
          x: Math.floor(dx),
          y: Math.floor(dy),
          w: Math.ceil(dw),
          h: Math.ceil(dh)
        })
        for (let py = box.y; py < box.y + box.h; py++) {
          const srcY = Math.floor(sy + ((py - dy) * sh) / dh)
          if (srcY < 0 || srcY >= src.h) {
            continue
          }
          for (let px = box.x; px < box.x + box.w; px++) {
            const srcX = Math.floor(sx + ((px - dx) * sw) / dw)
            const alpha = srcX >= 0 && srcX < src.w ? src.data[(srcY * src.w + srcX) * 4 + 3] : 0
            if (alpha > 0) {
              dst.data[(py * dst.w + px) * 4 + 3] = alpha
            }
          }
        }
      },
      getImageData: () => ({ data: new Uint8ClampedArray(getSurface(canvas).data) }),
      putImageData: (img: { data: Uint8ClampedArray }) => {
        const s = getSurface(canvas)
        if (img.data.length === s.data.length) {
          s.data.set(img.data)
        }
      }
    }
  }

  Reflect.set(HTMLCanvasElement.prototype, 'getContext', function (this: HTMLCanvasElement) {
    return makeCtx(this)
  })

  return {
    readAlpha: (canvas, x, y) => {
      const s = surfaces.get(canvas)
      return !s || x < 0 || y < 0 || x >= s.w || y >= s.h ? 0 : s.data[(y * s.w + x) * 4 + 3]
    },
    clearSurface: (canvas) => {
      surfaces.get(canvas)?.data.fill(0)
    },
    restore: () => {
      Reflect.set(HTMLCanvasElement.prototype, 'getContext', origGetContext)
    }
  }
}

describe('playConstruction expansion sequence', () => {
  let bitmapEnv: ReturnType<typeof installBitmapCanvas2d>
  const handles: FloorSceneHandle[] = []

  const mount = (scene: FloorScene, animate: boolean) => {
    const canvas = document.createElement('canvas')
    const handle = towerScene.mountFloor(canvas, scene, {
      theme: 'light',
      pixelScale: 1,
      devicePixelRatio: 1,
      animate
    })
    handles.push(handle)
    return { canvas, handle }
  }

  beforeAll(() => {
    bitmapEnv = installBitmapCanvas2d()
  })
  afterAll(() => bitmapEnv.restore())
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    for (const h of handles.splice(0)) {
      h.destroy()
    }
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it.each<[string, RegularFloorScene | CommanderFloorScene]>([
    ['regular floor', MULTI_STATUS_REGULAR],
    ['commander floor', MULTI_STATUS_COMMANDER]
  ])(
    'paints unclipped shell at all 4 corners on steps 0..3 and hides people/bubbles on every step (%s)',
    async (_label, scene) => {
      const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')
      const drawBubbleSpy = vi.spyOn(pixelPeople, 'drawBubble')

      const { canvas, handle } = mount(scene, true)
      expect(drawSeatedSpy).toHaveBeenCalled()
      drawSeatedSpy.mockClear()
      drawBubbleSpy.mockClear()
      bitmapEnv.clearSurface(canvas)

      let resolved = false
      const done = handle.playConstruction().then(() => {
        resolved = true
      })

      // Frame 0 paints synchronously before the Promise settles (canvas was cleared above).
      expect(resolved).toBe(false)
      expect(drawSeatedSpy).not.toHaveBeenCalled()
      expect(drawBubbleSpy).not.toHaveBeenCalled()
      for (const [x, y] of CORNER_PROBES) {
        expect(bitmapEnv.readAlpha(canvas, x, y)).toBeGreaterThan(0)
      }

      for (let step = 1; step < CONSTRUCTION_TICKS; step++) {
        vi.advanceTimersByTime(TICK_MS)
        expect(resolved).toBe(false)
        expect(drawSeatedSpy).not.toHaveBeenCalled()
        expect(drawBubbleSpy).not.toHaveBeenCalled()
        if (step < 4) {
          for (const [x, y] of CORNER_PROBES) {
            expect(bitmapEnv.readAlpha(canvas, x, y)).toBeGreaterThan(0)
          }
        }
      }

      vi.advanceTimersByTime(TICK_MS)
      await done
      expect(resolved).toBe(true)
      expect(drawSeatedSpy).toHaveBeenCalled()
      expect(drawBubbleSpy).toHaveBeenCalled()
    }
  )

  it('resolves immediately when animate is false and leaves the final occupied state rendered', async () => {
    const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')
    const drawBubbleSpy = vi.spyOn(pixelPeople, 'drawBubble')

    const { canvas, handle } = mount(MULTI_STATUS_REGULAR, false)
    const initialCalls = drawSeatedSpy.mock.calls.length
    expect(initialCalls).toBeGreaterThan(0)
    expect(drawBubbleSpy).toHaveBeenCalled()

    let resolved = false
    await handle.playConstruction().then(() => {
      resolved = true
    })

    expect(resolved).toBe(true)
    expect(drawSeatedSpy).toHaveBeenCalledTimes(initialCalls)
    for (const [x, y] of CORNER_PROBES) {
      expect(bitmapEnv.readAlpha(canvas, x, y)).toBeGreaterThan(0)
    }
  })

  it('chains playArrival after playConstruction completion without exposing the arriving seat', async () => {
    const newFloorScene: RegularFloorScene = {
      kind: 'regular',
      floor: 2,
      seats: [MULTI_STATUS_REGULAR.seats[0], null, null, null, null]
    }
    const drawSeatedSpy = vi.spyOn(pixelPeople, 'drawSeated')
    const drawBubbleSpy = vi.spyOn(pixelPeople, 'drawBubble')

    const { handle } = mount(newFloorScene, true)
    drawSeatedSpy.mockClear()
    drawBubbleSpy.mockClear()

    let arrivalStarted = false
    const constructionDone = handle.playConstruction().then(() => {
      drawSeatedSpy.mockClear()
      drawBubbleSpy.mockClear()
      arrivalStarted = true
      void handle.playArrival(0)
    })

    for (let step = 1; step < CONSTRUCTION_TICKS; step++) {
      vi.advanceTimersByTime(TICK_MS)
    }
    expect(drawSeatedSpy).not.toHaveBeenCalled()
    expect(drawBubbleSpy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(TICK_MS)
    await constructionDone

    expect(arrivalStarted).toBe(true)
    expect(drawBubbleSpy).not.toHaveBeenCalled()
    expect(drawSeatedSpy).toHaveBeenCalledTimes(1)
    expect(drawSeatedSpy.mock.calls[0]?.[2]).toBe('stopped')
  })

  it('sizes floor canvases and courier backing store strictly from options.devicePixelRatio even when window.devicePixelRatio differs', () => {
    const origDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')
    try {
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 2 })

      // Floor canvas stays 768x320 CSS when options.devicePixelRatio is 1 despite window.devicePixelRatio === 2
      const canvas = document.createElement('canvas')
      sizeCanvas(canvas, 384, 160, { pixelScale: 2, devicePixelRatio: 1 })
      expect(canvas.width).toBe(768)
      expect(canvas.height).toBe(320)
      expect(canvas.style.width).toBe('768px')
      expect(canvas.style.height).toBe('320px')

      // Fractional DPR (1.5) is preserved without rounding
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 1 })
      sizeCanvas(canvas, 384, 160, { pixelScale: 3, devicePixelRatio: 1.5 })
      expect(canvas.width).toBe(1152)
      expect(canvas.style.width).toBe('768px')

      // Courier layer sizes backing store from options.devicePixelRatio, not window.devicePixelRatio
      Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 2 })
      const host = document.createElement('div')
      Object.defineProperty(host, 'clientWidth', { configurable: true, value: 768 })
      Object.defineProperty(host, 'clientHeight', { configurable: true, value: 400 })
      const courier = towerScene.mountCourierLayer(host, {
        theme: 'light',
        pixelScale: 2,
        devicePixelRatio: 1,
        animate: true
      })
      void courier.send({ kind: 'letter', from: { x: 80, y: 120 }, to: { x: 240, y: 120 } })
      const courierCanvas = host.querySelector('canvas')!
      expect(courierCanvas.width).toBe(768)

      courier.update({ theme: 'light', pixelScale: 4, devicePixelRatio: 2, animate: true })
      expect(courierCanvas.width).toBe(1536)
      courier.destroy()
    } finally {
      if (origDpr) {
        Object.defineProperty(window, 'devicePixelRatio', origDpr)
      }
    }
  })
})
