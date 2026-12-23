// Strictly event-driven cross-floor courier overlay following the aligned elevator shaft (shared 10fps clock).
import layoutsData from '../../../assets/pixel-tower/scene-layouts.json'
import { normalizeDevicePixelRatio } from './tower-scene-cache'
import { subscribeTowerClock } from './tower-scene-clock'
import {
  TOWER_FLOOR_WIDTH,
  type CourierLayerHandle,
  type CourierRoute,
  type SceneOptions,
  type ScenePoint
} from './tower-scene-contract'
import { drawMiniFile, drawMiniLetter, drawPixelSparkle } from './tower-scene-cues'
import type { SceneTheme } from './tower-scene-palette'

const ELEVATOR_X = layoutsData.anchors.elevator.x

type ActiveFlight = {
  readonly route: CourierRoute
  step: number
  readonly totalSteps: number
  readonly resolve: () => void
}

export type CourierSample = {
  readonly x: number
  readonly y: number
  readonly trail: readonly ScenePoint[]
  readonly inShaft: boolean
  readonly landing: boolean
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Deterministic art-pixel courier position along same-floor arc or 3-leg elevator shaft route. */
export function sampleCourierRoute(route: CourierRoute, progress: number): CourierSample {
  const t = Math.max(0, Math.min(1, progress))
  const sameFloor = Math.abs(route.from.y - route.to.y) < 12

  if (sameFloor) {
    const pt = (u: number): ScenePoint => ({
      x: Math.round(lerp(route.from.x, route.to.x, u)),
      y: Math.round(lerp(route.from.y, route.to.y, u) - Math.sin(u * Math.PI) * 10)
    })
    const cur = pt(t)
    const trail = t > 0.08 ? [pt(Math.max(0, t - 0.1)), pt(Math.max(0, t - 0.2))] : []
    return { x: cur.x, y: cur.y, trail, inShaft: false, landing: t >= 0.88 }
  }

  const eval3Leg = (u: number): { x: number; y: number; inShaft: boolean } => {
    if (u < 0.3) {
      const k = u / 0.3
      return {
        x: Math.round(lerp(route.from.x, ELEVATOR_X, k)),
        y: Math.round(route.from.y - Math.sin(k * Math.PI) * 4),
        inShaft: false
      }
    }
    if (u < 0.72) {
      const k = (u - 0.3) / 0.42
      return {
        x: ELEVATOR_X,
        y: Math.round(lerp(route.from.y, route.to.y, k)),
        inShaft: true
      }
    }
    const k = Math.min(1, (u - 0.72) / 0.2)
    return {
      x: Math.round(lerp(ELEVATOR_X, route.to.x, k)),
      y: Math.round(route.to.y - Math.sin(k * Math.PI) * 4),
      inShaft: false
    }
  }

  const cur = eval3Leg(t)
  const trail: ScenePoint[] = []
  for (const dt of [0.06, 0.12, 0.18]) {
    if (t > dt) {
      const prev = eval3Leg(t - dt)
      trail.push({ x: prev.x, y: prev.y })
    }
  }
  return { x: cur.x, y: cur.y, trail, inShaft: cur.inShaft, landing: t >= 0.9 }
}

/** Paints one courier sprite + trail + landing sparkle in tower art pixels (origin at top-left of roof). */
export function drawCourierOnCanvas(
  ctx: CanvasRenderingContext2D,
  route: CourierRoute,
  progress: number,
  scale: number,
  theme: SceneTheme,
  originDeviceX = 0,
  originDeviceY = 0
): void {
  const sample = sampleCourierRoute(route, progress)
  const isLetter = route.kind === 'letter'
  const glowColor = isLetter ? '#FFE97D' : '#A6D6FA'
  const trailColor = isLetter ? 'rgba(255, 233, 125, 0.72)' : 'rgba(166, 214, 250, 0.72)'

  ctx.save()
  ctx.translate(originDeviceX, originDeviceY)
  ctx.imageSmoothingEnabled = false

  if (sample.inShaft) {
    // Subtle vertical shaft glow pulse strictly inside the aligned elevator column
    ctx.fillStyle = isLetter ? 'rgba(255, 232, 148, 0.30)' : 'rgba(166, 214, 250, 0.30)'
    ctx.fillRect((ELEVATOR_X - 6) * scale, (sample.y - 15) * scale, 12 * scale, 30 * scale)
  }

  sample.trail.forEach((pt, idx) => {
    ctx.fillStyle = trailColor
    ctx.globalAlpha = Math.max(0.28, 0.85 - idx * 0.22)
    const sz = idx === 0 ? 3 : 2
    ctx.fillRect((pt.x - 1) * scale, (pt.y - 1) * scale, sz * scale, sz * scale)
  })
  ctx.globalAlpha = 1

  // Soft 1px courier aura so moving envelope/file pops cleanly over bookcases & evening timber
  ctx.fillStyle = isLetter ? 'rgba(255, 238, 156, 0.34)' : 'rgba(176, 224, 255, 0.34)'
  ctx.fillRect((sample.x - 7) * scale, (sample.y - 6) * scale, 14 * scale, 12 * scale)

  if (isLetter) {
    drawMiniLetter(ctx, sample.x, sample.y, scale, theme)
  } else {
    drawMiniFile(ctx, sample.x, sample.y, scale, theme)
  }

  if (sample.landing) {
    drawPixelSparkle(ctx, sample.x, sample.y, 6, scale, glowColor)
  }
  ctx.restore()
}

function flightDurationTicks(route: CourierRoute): number {
  const dx = Math.abs(route.from.x - route.to.x)
  const dy = Math.abs(route.from.y - route.to.y)
  if (dy < 12) {
    return 10
  }
  const dist = dx + dy
  return Math.max(14, Math.min(22, Math.round(12 + dist / 45)))
}

export function createCourierLayer(
  host: HTMLElement,
  initialOptions: SceneOptions
): CourierLayerHandle {
  let options = initialOptions
  let destroyed = false
  let unsubscribeClock: (() => void) | null = null
  const activeFlights: ActiveFlight[] = []

  const hadInlinePosition = host.style.position
  const computedPos = typeof window !== 'undefined' ? window.getComputedStyle(host).position : ''
  const patchedPosition = computedPos === 'static' && hadInlinePosition === ''
  if (patchedPosition) {
    host.style.position = 'relative'
  }

  const canvas = document.createElement('canvas')
  canvas.style.position = 'absolute'
  canvas.style.inset = '0'
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.pointerEvents = 'none'
  canvas.style.zIndex = '20'
  canvas.style.imageRendering = 'pixelated'
  host.appendChild(canvas)

  const resolveAllFlights = (): void => {
    if (activeFlights.length === 0) {
      return
    }
    const pending = activeFlights.splice(0)
    for (const flight of pending) {
      flight.resolve()
    }
  }

  const clearCanvas = (): void => {
    const ctx = canvas.getContext('2d')
    if (ctx && canvas.width > 0 && canvas.height > 0) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }

  const renderFlights = (): void => {
    if (destroyed) {
      return
    }
    if (activeFlights.length === 0) {
      clearCanvas()
      return
    }
    const dpr = normalizeDevicePixelRatio(options.devicePixelRatio)
    const hostW = Math.max(1, host.clientWidth)
    const hostH = Math.max(1, host.clientHeight)
    const targetW = Math.round(hostW * dpr)
    const targetH = Math.round(hostH * dpr)
    if (canvas.width !== targetW) {
      canvas.width = targetW
    }
    if (canvas.height !== targetH) {
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const scale = Math.max(
      1,
      Math.floor(Number.isFinite(options.pixelScale) ? options.pixelScale : 1)
    )
    const towerDevW = TOWER_FLOOR_WIDTH * scale
    const originX = Math.max(0, Math.floor((targetW - towerDevW) / 2))

    for (const flight of activeFlights) {
      const progress = flight.step / Math.max(1, flight.totalSteps - 1)
      drawCourierOnCanvas(ctx, flight.route, progress, scale, options.theme, originX, 0)
    }
  }

  const stopClockIfIdle = (): void => {
    if (activeFlights.length === 0 && unsubscribeClock) {
      unsubscribeClock()
      unsubscribeClock = null
    }
  }

  const onTick = (): void => {
    if (destroyed || !options.animate) {
      resolveAllFlights()
      clearCanvas()
      stopClockIfIdle()
      return
    }
    for (let i = activeFlights.length - 1; i >= 0; i--) {
      activeFlights[i].step += 1
      if (activeFlights[i].step >= activeFlights[i].totalSteps) {
        const [done] = activeFlights.splice(i, 1)
        done.resolve()
      }
    }
    renderFlights()
    stopClockIfIdle()
  }

  return {
    send(route: CourierRoute): Promise<void> {
      if (destroyed || !options.animate) {
        return Promise.resolve()
      }
      const dist = Math.hypot(route.to.x - route.from.x, route.to.y - route.from.y)
      if (dist < 1) {
        return Promise.resolve()
      }
      return new Promise<void>((resolve) => {
        activeFlights.push({
          route,
          step: 0,
          totalSteps: flightDurationTicks(route),
          resolve
        })
        renderFlights()
        if (!unsubscribeClock) {
          unsubscribeClock = subscribeTowerClock(onTick)
        }
      })
    },
    update(nextOptions: SceneOptions): void {
      if (destroyed) {
        return
      }
      options = nextOptions
      if (!options.animate) {
        resolveAllFlights()
        clearCanvas()
        stopClockIfIdle()
        return
      }
      renderFlights()
    },
    destroy(): void {
      destroyed = true
      resolveAllFlights()
      if (unsubscribeClock) {
        unsubscribeClock()
        unsubscribeClock = null
      }
      canvas.width = 0
      canvas.height = 0
      canvas.remove()
      if (patchedPosition) {
        host.style.position = hadInlinePosition
      }
    }
  }
}
