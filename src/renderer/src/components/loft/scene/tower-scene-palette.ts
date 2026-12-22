// Shared palette resolution, cached prop sprites, shadows, and 256x112 cutaway timber frame.
import paletteData from '../../../assets/pixel-tower/palette.json'
import spritesData from '../../../assets/pixel-tower/scene-sprites.json'
import {
  BoundedCache,
  rasterizeSprite,
  type IndexedSprite
} from '../../../lib/pixel-people/pixel-sprite-decode'
import { TOWER_FLOOR_HEIGHT, TOWER_FLOOR_WIDTH } from './tower-scene-contract'

export type SceneTheme = 'light' | 'dark'

const PALETTE: Readonly<Record<string, string>> = paletteData.palette
const DARK_EXTERIOR: Readonly<Record<string, string>> = paletteData.darkOverrides
const SPRITES = spritesData.sprites as Readonly<Record<string, IndexedSprite>>
const propSpriteCache = new BoundedCache<HTMLCanvasElement>(128)

export function sceneColor(token: string, theme: SceneTheme = 'light'): string {
  if (theme === 'dark' && DARK_EXTERIOR[token]) {
    return DARK_EXTERIOR[token]
  }
  return PALETTE[token] ?? '#000000'
}

export function getSceneSprite(
  name: string,
  theme: SceneTheme = 'light'
): HTMLCanvasElement | null {
  const key = `${name}|${theme}`
  const hit = propSpriteCache.get(key)
  if (hit) {
    return hit
  }
  const src = SPRITES[name]
  if (!src) {
    return null
  }
  const overrides = theme === 'dark' ? DARK_EXTERIOR : undefined
  const canvas = rasterizeSprite(src, PALETTE, undefined, overrides)
  propSpriteCache.set(key, canvas)
  return canvas
}

export function drawSpriteAt(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  theme: SceneTheme = 'light'
): void {
  const spr = getSceneSprite(name, theme)
  if (spr) {
    ctx.drawImage(spr, x, y)
  }
}

export function drawGroundedShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  ctx.fillStyle = 'rgba(56, 34, 24, 0.24)'
  ctx.fillRect(x + 1, y, Math.max(0, w - 2), h)
  if (h >= 3) {
    ctx.fillRect(x, y + 1, w, h - 2)
  }
}

export function drawOuterCutawayFrame(ctx: CanvasRenderingContext2D, theme: SceneTheme): void {
  const w = TOWER_FLOOR_WIDTH
  const h = TOWER_FLOOR_HEIGHT
  // Top ceiling slab beam (y=0..4, 5px cutaway timber)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(0, 0, w, 1)
  ctx.fillStyle = sceneColor('wf1')
  ctx.fillRect(1, 1, w - 2, 1)
  ctx.fillStyle = sceneColor('wf2')
  ctx.fillRect(1, 2, w - 2, 1)
  ctx.fillStyle = sceneColor('wf3')
  ctx.fillRect(1, 3, w - 2, 1)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(4, 4, w - 8, 1)

  // Bottom floor slab beam (y=107..111, 5px cutaway timber)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(4, h - 5, w - 8, 1)
  ctx.fillStyle = sceneColor('wf1')
  ctx.fillRect(1, h - 4, w - 2, 1)
  ctx.fillStyle = sceneColor('wf2')
  ctx.fillRect(1, h - 3, w - 2, 1)
  ctx.fillStyle = sceneColor('wf3')
  ctx.fillRect(1, h - 2, w - 2, 1)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(0, h - 1, w, 1)

  // Left and right outer vertical timber columns (5px thick)
  for (const bx of [0, w - 5]) {
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(bx, 0, 1, h)
    ctx.fillRect(bx + 4, 0, 1, h)
    ctx.fillStyle = sceneColor('wf1')
    ctx.fillRect(bx + 1, 1, 1, h - 2)
    ctx.fillStyle = sceneColor('wf2')
    ctx.fillRect(bx + 2, 1, 1, h - 2)
    ctx.fillStyle = sceneColor('wf3')
    ctx.fillRect(bx + 3, 1, 1, h - 2)
  }

  // Corner timber mortise joints & wood grain ticks
  ctx.fillStyle = sceneColor('wf4')
  for (const [cx, cy] of [
    [1, 1],
    [w - 4, 1],
    [1, h - 4],
    [w - 4, h - 4]
  ]) {
    ctx.fillRect(cx, cy + 2, 3, 1)
  }
  for (let gx = 20; gx < w - 20; gx += 34) {
    ctx.fillRect(gx, 2, 10, 1)
    ctx.fillRect(gx + 12, h - 3, 9, 1)
  }
  for (let gy = 16; gy < h - 16; gy += 26) {
    ctx.fillRect(2, gy, 1, 8)
    ctx.fillRect(w - 3, gy + 8, 1, 8)
  }

  if (theme === 'dark') {
    ctx.fillStyle = sceneColor('outerRim', theme)
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillRect(w - 1, 0, 1, 1)
    ctx.fillRect(0, h - 1, 1, 1)
    ctx.fillRect(w - 1, h - 1, 1, 1)
  }
}
