// Bounded integer-scaled backdrop LRU cache and canvas sizing helpers.
import layoutsData from '../../../assets/pixel-tower/scene-layouts.json'
import { BoundedCache, createPixelCanvas } from '../../../lib/pixel-people/pixel-sprite-decode'
import {
  buildCommanderFloorBackdrop,
  buildGroundBackdrop,
  buildRegularFloorBackdrop,
  buildRoofBackdrop
} from './tower-scene-backdrop'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  type FloorScene,
  type SceneOptions
} from './tower-scene-contract'
import type { ActiveCue } from './tower-scene-cues'
import { renderFloorFrame, type MotionOverlay } from './tower-scene-motion'

const ART_VERSION = layoutsData.artVersion
const backdropCache = new BoundedCache<HTMLCanvasElement>(64)

export function normalizeScale(pixelScale: number): number {
  return Math.max(1, Math.floor(Number.isFinite(pixelScale) ? pixelScale : 1))
}

export function normalizeDevicePixelRatio(devicePixelRatio: number): number {
  return Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
}

export function sizeCanvas(
  canvas: HTMLCanvasElement,
  artWidth: number,
  artHeight: number,
  options: Pick<SceneOptions, 'pixelScale' | 'devicePixelRatio'>
): number {
  const scale = normalizeScale(options.pixelScale)
  const targetW = artWidth * scale
  const targetH = artHeight * scale
  if (canvas.width !== targetW) {
    canvas.width = targetW
  }
  if (canvas.height !== targetH) {
    canvas.height = targetH
  }
  const dpr = normalizeDevicePixelRatio(options.devicePixelRatio)
  canvas.style.width = `${targetW / dpr}px`
  canvas.style.height = `${targetH / dpr}px`
  canvas.style.display = 'block'
  canvas.style.imageRendering = 'pixelated'
  return scale
}

export function getCachedBackdrop(
  kind: 'regular' | 'commander' | 'roof' | 'ground',
  floor: number,
  theme: 'light' | 'dark',
  pixelScale: number,
  shellOnly = false
): HTMLCanvasElement {
  const scale = normalizeScale(pixelScale)
  const key = `${ART_VERSION}|${kind}|${floor}|${shellOnly ? 's' : 'f'}|${theme}|${scale}`
  const hit = backdropCache.get(key)
  if (hit) {
    return hit
  }
  const base =
    kind === 'regular'
      ? buildRegularFloorBackdrop(floor, theme, shellOnly)
      : kind === 'commander'
        ? buildCommanderFloorBackdrop(floor, theme, shellOnly)
        : kind === 'roof'
          ? buildRoofBackdrop(theme)
          : buildGroundBackdrop(theme)
  if (scale === 1) {
    backdropCache.set(key, base)
    return base
  }
  const scaled = createPixelCanvas(base.width * scale, base.height * scale)
  const sctx = scaled.getContext('2d')
  if (sctx) {
    sctx.imageSmoothingEnabled = false
    sctx.drawImage(base, 0, 0, scaled.width, scaled.height)
  }
  backdropCache.set(key, scaled)
  return scaled
}

/** Internal fixture helper: renders a deterministic snapshot at any tick or motion phase. */
export function renderFloorSnapshot(
  canvas: HTMLCanvasElement,
  scene: FloorScene,
  options: SceneOptions,
  tick: number,
  motion?: MotionOverlay | null,
  cues?: readonly ActiveCue[]
): void {
  const scale = sizeCanvas(canvas, TOWER_FLOOR_WIDTH, TOWER_FLOOR_HEIGHT, options)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return
  }
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  renderFloorFrame(
    ctx,
    scene,
    scale,
    options.theme,
    tick,
    (k, f, t, s, sh) => getCachedBackdrop(k, f, t, s, sh),
    { animate: tick > 0 },
    motion,
    cues
  )
}
