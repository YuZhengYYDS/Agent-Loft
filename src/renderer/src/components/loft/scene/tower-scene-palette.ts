// Shared palette resolution, cached prop sprites, shadows, and cutaway timber frame.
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
// Dusk palette overrides scoped strictly to roof & ground exterior strips in dark mode.
const DARK_EXTERIOR_STRIP_OVERRIDES: Readonly<Record<string, string>> = {
  ...DARK_EXTERIOR,
  rf1: '#824C4A',
  rf2: '#63373E',
  rf3: '#462532',
  rf4: '#361D29',
  st1: '#6A6578',
  st2: '#504C5E',
  st3: '#393545',
  st4: '#2D2938',
  wf1: '#9E6E52',
  wf2: '#805442',
  wf3: '#613D34',
  wf4: '#472B29',
  lf1: '#567E61',
  lf2: '#3C614B',
  lf3: '#294639',
  lf4: '#1C302B',
  cN1: '#B86D70',
  mu1: '#C9A45C',
  sky2: '#24305A',
  sky3: '#3B4A7E',
  cld1: '#6476A8'
}
const SPRITES: Readonly<Record<string, IndexedSprite>> = spritesData.sprites
const propSpriteCache = new BoundedCache<HTMLCanvasElement>(128)

export function sceneColor(token: string, theme: SceneTheme = 'light'): string {
  if (theme === 'dark' && DARK_EXTERIOR[token]) {
    return DARK_EXTERIOR[token]
  }
  return PALETTE[token] ?? '#000000'
}

export function exteriorColor(token: string, theme: SceneTheme = 'light'): string {
  if (theme === 'dark' && DARK_EXTERIOR_STRIP_OVERRIDES[token]) {
    return DARK_EXTERIOR_STRIP_OVERRIDES[token]
  }
  return sceneColor(token, theme)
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

export function drawExteriorSpriteAt(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  theme: SceneTheme = 'light'
): void {
  if (theme !== 'dark') {
    drawSpriteAt(ctx, name, x, y, theme)
    return
  }
  const key = `${name}|dark|ext`
  let spr = propSpriteCache.get(key)
  if (!spr) {
    const src = SPRITES[name]
    if (!src) {
      return
    }
    spr = rasterizeSprite(src, PALETTE, undefined, DARK_EXTERIOR_STRIP_OVERRIDES)
    propSpriteCache.set(key, spr)
  }
  ctx.drawImage(spr, x, y)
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

function drawPixelEllipse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  scale: number,
  color: string
): void {
  ctx.fillStyle = color
  for (let dy = -ry; dy <= ry; dy++) {
    const ny = dy / Math.max(1, ry)
    const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - ny * ny)))
    if (span > 0) {
      ctx.fillRect((cx - span) * scale, (cy + dy) * scale, span * 2 * scale, scale)
    }
  }
}

export function drawSelectionGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  scale: number,
  theme: SceneTheme
): void {
  // Soft stepped pixel-art lavender floor glow grounded beneath desk and chair (no wireframe box).
  drawPixelEllipse(
    ctx,
    cx,
    cy,
    rx,
    ry,
    scale,
    theme === 'dark' ? 'rgba(170, 140, 235, 0.18)' : 'rgba(138, 104, 198, 0.16)'
  )
  drawPixelEllipse(
    ctx,
    cx,
    cy,
    Math.max(4, rx - 5),
    Math.max(2, ry - 2),
    scale,
    theme === 'dark' ? 'rgba(196, 170, 248, 0.24)' : 'rgba(154, 122, 214, 0.22)'
  )
  drawPixelEllipse(
    ctx,
    cx,
    cy,
    Math.max(3, rx - 12),
    Math.max(1, ry - 4),
    scale,
    theme === 'dark' ? 'rgba(232, 218, 255, 0.20)' : 'rgba(224, 206, 255, 0.26)'
  )
}

export function drawOuterCutawayFrame(ctx: CanvasRenderingContext2D, theme: SceneTheme): void {
  const w = TOWER_FLOOR_WIDTH
  const h = TOWER_FLOOR_HEIGHT
  // Top ceiling slab beam (y=0..7)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(0, 0, w, 1)
  ctx.fillStyle = sceneColor('wf1')
  ctx.fillRect(1, 1, w - 2, 2)
  ctx.fillStyle = sceneColor('wf2')
  ctx.fillRect(1, 3, w - 2, 2)
  ctx.fillStyle = sceneColor('wf3')
  ctx.fillRect(1, 5, w - 2, 2)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(7, 7, w - 14, 1)

  // Bottom floor slab beam (y=153..159)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(7, h - 7, w - 14, 1)
  ctx.fillStyle = sceneColor('wf1')
  ctx.fillRect(1, h - 6, w - 2, 2)
  ctx.fillStyle = sceneColor('wf2')
  ctx.fillRect(1, h - 4, w - 2, 2)
  ctx.fillStyle = sceneColor('wf3')
  ctx.fillRect(1, h - 2, w - 2, 1)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(0, h - 1, w, 1)

  // Left and right outer vertical timber columns
  for (const bx of [0, w - 8]) {
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(bx, 0, 1, h)
    ctx.fillRect(bx + 7, 0, 1, h)
    ctx.fillStyle = sceneColor('wf1')
    ctx.fillRect(bx + 1, 1, 2, h - 2)
    ctx.fillStyle = sceneColor('wf2')
    ctx.fillRect(bx + 3, 1, 2, h - 2)
    ctx.fillStyle = sceneColor('wf3')
    ctx.fillRect(bx + 5, 1, 2, h - 2)
  }

  // Corner timber mortise joints & wood grain ticks
  ctx.fillStyle = sceneColor('wf4')
  for (const [cx, cy] of [
    [1, 1],
    [w - 7, 1],
    [1, h - 6],
    [w - 7, h - 6]
  ]) {
    ctx.fillRect(cx, cy + 4, 6, 1)
  }
  for (let gx = 28; gx < w - 28; gx += 46) {
    ctx.fillRect(gx, 3, 14, 1)
    ctx.fillRect(gx + 16, h - 4, 12, 1)
  }
  for (let gy = 22; gy < h - 22; gy += 34) {
    ctx.fillRect(3, gy, 1, 10)
    ctx.fillRect(w - 5, gy + 10, 1, 10)
  }

  if (theme === 'dark') {
    ctx.fillStyle = sceneColor('outerRim', theme)
    ctx.fillRect(0, 0, 1, 1)
    ctx.fillRect(w - 1, 0, 1, 1)
    ctx.fillRect(0, h - 1, 1, 1)
    ctx.fillRect(w - 1, h - 1, 1, 1)
  }
}
