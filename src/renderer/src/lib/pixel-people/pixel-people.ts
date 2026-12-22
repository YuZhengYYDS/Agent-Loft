// Original synchronous 16-bit pixel character library for Living Pixel Tower.
import { BOT_MASCOT_IDS, type BotMascotId } from '../../../../shared/bot-avatar'
import bubblesData from '../../assets/pixel-tower/bubbles.json'
import paletteData from '../../assets/pixel-tower/palette.json'
import partsData from '../../assets/pixel-tower/people-parts.json'
import rosterData from '../../assets/pixel-tower/people-roster.json'
import type {
  PixelBubble,
  PixelPeople,
  PixelPersonSpec,
  PixelPortraitKind,
  PixelPose,
  PixelView
} from './pixel-people-contract'
import {
  BoundedCache,
  blitPixelCanvas,
  createPixelCanvas,
  rasterizeSprite,
  type IndexedSprite
} from './pixel-sprite-decode'

type RosterEntry = {
  readonly hero: string
  readonly designed: boolean
  readonly colors: Readonly<Record<string, string>>
}

const ART_VERSION = partsData.artVersion
const PALETTE: Readonly<Record<string, string>> = paletteData.palette
const SPRITES = partsData.sprites as Readonly<Record<string, IndexedSprite>>
const BUBBLES = bubblesData.bubbles as Readonly<Record<string, IndexedSprite>>
const ROSTER = rosterData.roster as Readonly<Record<string, RosterEntry>>

const PORTRAIT_SIZES: Readonly<Record<PixelPortraitKind, number>> = {
  icon: partsData.sizes.icon,
  portrait: partsData.sizes.portrait,
  bust: partsData.sizes.bust
}

const SEATED_SIDE_SIZE = partsData.sizes.seatedSide
const SEATED_FRONT_SIZE = partsData.sizes.seatedFront
const BUBBLE_SIZE = bubblesData.size

const M1_POSES = new Set<PixelPose>(['idle', 'typing', 'raise-hand'])

const spriteCache = new BoundedCache<HTMLCanvasElement>(256)
const urlCache = new BoundedCache<string>(256)

function resolveEntry(mascotId: BotMascotId): RosterEntry {
  return ROSTER[mascotId] ?? ROSTER.R3
}

function normalizePose(pose: PixelPose): 'idle' | 'typing' | 'raise-hand' {
  if (M1_POSES.has(pose)) {
    return pose as 'idle' | 'typing' | 'raise-hand'
  }
  return 'idle'
}

function getRasterized(
  cacheKey: string,
  spriteKey: string,
  colors?: Readonly<Record<string, string>>,
  fromBubbles = false
): HTMLCanvasElement | null {
  const hit = spriteCache.get(cacheKey)
  if (hit) {
    return hit
  }
  const source = fromBubbles ? BUBBLES[spriteKey] : SPRITES[spriteKey]
  if (!source) {
    return null
  }
  const canvas = rasterizeSprite(source, PALETTE, colors)
  spriteCache.set(cacheKey, canvas)
  return canvas
}

function portraitCanvas(spec: PixelPersonSpec, kind: PixelPortraitKind): HTMLCanvasElement | null {
  const entry = resolveEntry(spec.mascotId)
  const spriteKey = `${kind}:${entry.hero}`
  const cacheKey = `${ART_VERSION}|p|${spec.mascotId}|${spec.outfit ?? ''}|${kind}`
  return getRasterized(cacheKey, spriteKey, entry.colors)
}

function seatedCanvas(
  spec: PixelPersonSpec,
  pose: PixelPose,
  view: PixelView
): HTMLCanvasElement | null {
  const entry = resolveEntry(spec.mascotId)
  const resolvedPose = normalizePose(pose)
  const baseView = view === 'front' ? 'seated-front' : 'seated-right'
  const spriteKey = `${baseView}:${entry.hero}:${resolvedPose}`
  const cacheKey = `${ART_VERSION}|s|${spec.mascotId}|${spec.outfit ?? ''}|${baseView}|${resolvedPose}`
  return getRasterized(cacheKey, spriteKey, entry.colors)
}

function bubbleCanvas(bubble: PixelBubble): HTMLCanvasElement | null {
  const spriteKey = BUBBLES[bubble] ? bubble : 'question'
  const cacheKey = `${ART_VERSION}|b|${spriteKey}`
  return getRasterized(cacheKey, spriteKey, undefined, true)
}

export const pixelPeople: PixelPeople = {
  artVersion: ART_VERSION,
  mascotIds: BOT_MASCOT_IDS,

  portraitSize(kind: PixelPortraitKind): number {
    return PORTRAIT_SIZES[kind]
  },

  drawPortrait(
    ctx: CanvasRenderingContext2D,
    spec: PixelPersonSpec,
    kind: PixelPortraitKind,
    x: number,
    y: number,
    scale: number
  ): void {
    const src = portraitCanvas(spec, kind)
    if (!src) {
      return
    }
    blitPixelCanvas(ctx, src, x, y, scale, false)
  },

  portraitUrl(spec: PixelPersonSpec, kind: PixelPortraitKind, scale: number): string {
    const s = Math.max(1, Math.round(scale))
    const key = `${ART_VERSION}|${spec.mascotId}|${spec.outfit ?? ''}|${kind}|${s}`
    const cached = urlCache.get(key)
    if (cached) {
      return cached
    }
    const size = PORTRAIT_SIZES[kind]
    const canvas = createPixelCanvas(size * s, size * s)
    const ctx = canvas.getContext('2d')
    if (ctx) {
      this.drawPortrait(ctx, spec, kind, 0, 0, s)
    }
    const url = canvas.toDataURL('image/png')
    urlCache.set(key, url)
    return url
  },

  seatedSize(view: PixelView): { width: number; height: number } {
    return view === 'front'
      ? { width: SEATED_FRONT_SIZE.width, height: SEATED_FRONT_SIZE.height }
      : { width: SEATED_SIDE_SIZE.width, height: SEATED_SIDE_SIZE.height }
  },

  poseFrames(_pose: PixelPose): number {
    // M1 static baseline frames; multi-frame animations expand in M2.
    return 1
  },

  drawSeated(
    ctx: CanvasRenderingContext2D,
    spec: PixelPersonSpec,
    pose: PixelPose,
    _frame: number,
    view: PixelView,
    x: number,
    y: number,
    scale: number
  ): void {
    const src = seatedCanvas(spec, pose, view)
    if (!src) {
      return
    }
    blitPixelCanvas(ctx, src, x, y, scale, view === 'left')
  },

  bubbleSize: BUBBLE_SIZE,

  bubbleFrames(_bubble: PixelBubble): number {
    return 1
  },

  drawBubble(
    ctx: CanvasRenderingContext2D,
    bubble: PixelBubble,
    _frame: number,
    x: number,
    y: number,
    scale: number
  ): void {
    const src = bubbleCanvas(bubble)
    if (!src) {
      return
    }
    blitPixelCanvas(ctx, src, x, y, scale, false)
  }
}
