// Fixture-only procedural pixel people stand-in. Production code must never import this file.
import { BOT_MASCOT_IDS } from '../../../../../../shared/bot-avatar'
import type {
  PixelBubble,
  PixelPeople,
  PixelPersonSpec,
  PixelPortraitKind,
  PixelPose,
  PixelView
} from '@/lib/pixel-people/pixel-people-contract'
import { CHARACTER_OUTLINE, characterStyleFor, type CharacterStyle } from './blueprint-styles'

function px(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  s: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color
  ctx.fillRect(ox + x * s, oy + y * s, w * s, h * s)
}

function drawBustSprite(
  ctx: CanvasRenderingContext2D,
  style: CharacterStyle,
  ox: number,
  oy: number,
  s: number
): void {
  const o = CHARACTER_OUTLINE
  if (style.accessory === 'bun') {
    px(ctx, ox, oy, s, 12, 2, 8, 5, o)
    px(ctx, ox, oy, s, 13, 3, 6, 3, style.hair)
    px(ctx, ox, oy, s, 14, 3, 3, 1, style.hairHi)
  }
  if (style.accessory === 'cap') {
    px(ctx, ox, oy, s, 8, 4, 16, 6, o)
    px(ctx, ox, oy, s, 9, 5, 14, 4, style.accent)
    px(ctx, ox, oy, s, 7, 9, 19, 3, o)
    px(ctx, ox, oy, s, 8, 10, 17, 1, '#237248')
  } else {
    px(ctx, ox, oy, s, 8, 5, 16, 12, o)
    px(ctx, ox, oy, s, 9, 6, 14, 9, style.hair)
    px(ctx, ox, oy, s, 11, 7, 8, 2, style.hairHi)
    px(ctx, ox, oy, s, 10, 4, 4, 2, o)
    px(ctx, ox, oy, s, 15, 3, 5, 3, o)
    px(ctx, ox, oy, s, 11, 5, 3, 2, style.hair)
    px(ctx, ox, oy, s, 16, 4, 3, 2, style.hair)
  }
  px(ctx, ox, oy, s, 9, 11, 14, 11, o)
  px(ctx, ox, oy, s, 10, 12, 12, 9, style.skin)
  px(ctx, ox, oy, s, 10, 19, 12, 2, style.skinShade)
  px(ctx, ox, oy, s, 10, 11, 12, 2, style.hair)
  px(ctx, ox, oy, s, 9, 11, 2, 4, style.hair)
  px(ctx, ox, oy, s, 21, 11, 2, 4, style.hair)
  if (style.accessory === 'headphones') {
    px(ctx, ox, oy, s, 7, 12, 3, 7, o)
    px(ctx, ox, oy, s, 8, 13, 2, 5, style.accent)
    px(ctx, ox, oy, s, 22, 12, 3, 7, o)
    px(ctx, ox, oy, s, 22, 13, 2, 5, style.accent)
  }
  px(ctx, ox, oy, s, 12, 15, 2, 2, o)
  px(ctx, ox, oy, s, 18, 15, 2, 2, o)
  px(ctx, ox, oy, s, 15, 19, 2, 1, '#9E6150')
  if (style.accessory === 'glasses-star' || style.accessory === 'glasses') {
    px(ctx, ox, oy, s, 10, 14, 5, 4, o)
    px(ctx, ox, oy, s, 17, 14, 5, 4, o)
    px(ctx, ox, oy, s, 11, 15, 3, 2, '#FFFFFF')
    px(ctx, ox, oy, s, 18, 15, 3, 2, '#FFFFFF')
    px(ctx, ox, oy, s, 12, 15, 1, 2, o)
    px(ctx, ox, oy, s, 19, 15, 1, 2, o)
    px(ctx, ox, oy, s, 15, 15, 2, 1, o)
  }
  px(ctx, ox, oy, s, 14, 21, 4, 2, style.skinShade)
  px(ctx, ox, oy, s, 6, 23, 20, 9, o)
  px(ctx, ox, oy, s, 7, 24, 18, 8, style.shirt)
  px(ctx, ox, oy, s, 7, 29, 18, 3, style.shirtShade)
  if (style.accessory === 'glasses-star') {
    px(ctx, ox, oy, s, 14, 24, 4, 7, '#F5F4FA')
    px(ctx, ox, oy, s, 15, 25, 2, 5, '#4A317A')
    px(ctx, ox, oy, s, 19, 27, 2, 2, style.accent)
  } else {
    px(ctx, ox, oy, s, 13, 24, 6, 2, style.accent)
  }
}

function drawSeatedSprite(
  ctx: CanvasRenderingContext2D,
  style: CharacterStyle,
  pose: PixelPose,
  frame: number,
  view: PixelView,
  ox: number,
  oy: number,
  s: number
): void {
  const o = CHARACTER_OUTLINE
  const bob = pose === 'typing' && frame % 2 === 1 ? 1 : 0
  ctx.save()
  ctx.globalAlpha = pose === 'away' ? 0.45 : 1
  if (view === 'front') {
    px(ctx, ox, oy, s, 6, 3 + bob, 12, 9, o)
    px(ctx, ox, oy, s, 7, 4 + bob, 10, 7, style.hair)
    px(ctx, ox, oy, s, 8, 5 + bob, 5, 2, style.hairHi)
    px(ctx, ox, oy, s, 7, 9 + bob, 10, 7, o)
    px(ctx, ox, oy, s, 8, 10 + bob, 8, 5, style.skin)
    if (style.accessory === 'glasses-star' || style.accessory === 'glasses') {
      px(ctx, ox, oy, s, 8, 11 + bob, 3, 3, o)
      px(ctx, ox, oy, s, 13, 11 + bob, 3, 3, o)
      px(ctx, ox, oy, s, 9, 12 + bob, 1, 1, '#FFFFFF')
      px(ctx, ox, oy, s, 14, 12 + bob, 1, 1, '#FFFFFF')
      px(ctx, ox, oy, s, 11, 12 + bob, 2, 1, o)
    } else {
      px(ctx, ox, oy, s, 9, 12 + bob, 2, 2, o)
      px(ctx, ox, oy, s, 13, 12 + bob, 2, 2, o)
    }
    px(ctx, ox, oy, s, 5, 16 + bob, 14, 12, o)
    px(ctx, ox, oy, s, 6, 17 + bob, 12, 10, style.shirt)
    px(ctx, ox, oy, s, 11, 17 + bob, 2, 7, '#F5F4FA')
    if (style.accessory === 'glasses-star') {
      px(ctx, ox, oy, s, 14, 20 + bob, 2, 2, style.accent)
    }
    ctx.restore()
    return
  }
  const fx = (x: number, w: number): number => (view === 'right' ? x : 24 - x - w)
  if (style.accessory === 'bun') {
    px(ctx, ox, oy, s, fx(4, 5), 2 + bob, 5, 4, o)
    px(ctx, ox, oy, s, fx(5, 3), 3 + bob, 3, 2, style.hair)
  }
  if (style.accessory === 'cap') {
    px(ctx, ox, oy, s, fx(6, 11), 3 + bob, 11, 5, o)
    px(ctx, ox, oy, s, fx(7, 9), 4 + bob, 9, 3, style.accent)
    px(ctx, ox, oy, s, fx(13, 6), 6 + bob, 6, 2, o)
  } else {
    px(ctx, ox, oy, s, fx(6, 11), 4 + bob, 11, 10, o)
    px(ctx, ox, oy, s, fx(7, 9), 5 + bob, 9, 8, style.hair)
  }
  px(ctx, ox, oy, s, fx(10, 7), 9 + bob, 7, 7, o)
  px(ctx, ox, oy, s, fx(11, 5), 10 + bob, 5, 5, style.skin)
  px(ctx, ox, oy, s, fx(14, 2), 11 + bob, 2, 2, o)
  if (style.accessory === 'headphones') {
    px(ctx, ox, oy, s, fx(8, 3), 9 + bob, 3, 5, o)
    px(ctx, ox, oy, s, fx(9, 2), 10 + bob, 2, 3, style.accent)
  }
  px(ctx, ox, oy, s, fx(6, 10), 16 + bob, 10, 11, o)
  px(ctx, ox, oy, s, fx(7, 8), 17 + bob, 8, 9, style.shirt)
  if (pose === 'raise-hand') {
    px(ctx, ox, oy, s, fx(14, 4), 10 + bob, 4, 9, o)
    px(ctx, ox, oy, s, fx(15, 2), 11 + bob, 2, 7, style.shirt)
    px(ctx, ox, oy, s, fx(15, 2), 9 + bob, 2, 2, style.skin)
  } else {
    px(ctx, ox, oy, s, fx(14, 6), 20 + bob, 6, 4, o)
    px(ctx, ox, oy, s, fx(15, 4), 21 + bob, 4, 2, style.skin)
  }
  px(ctx, ox, oy, s, fx(8, 9), 26, 9, 6, o)
  px(ctx, ox, oy, s, fx(9, 7), 27, 7, 4, '#3B4261')
  ctx.restore()
}

function drawBubbleSprite(
  ctx: CanvasRenderingContext2D,
  bubble: PixelBubble,
  ox: number,
  oy: number,
  s: number
): void {
  const o = CHARACTER_OUTLINE
  const bg =
    bubble === 'question'
      ? '#F7D24C'
      : bubble === 'alert'
        ? '#EB5757'
        : bubble === 'check'
          ? '#42B864'
          : '#F2F0FA'
  px(ctx, ox, oy, s, 2, 1, 12, 11, o)
  px(ctx, ox, oy, s, 3, 2, 10, 9, bg)
  px(ctx, ox, oy, s, 6, 12, 4, 2, o)
  px(ctx, ox, oy, s, 7, 12, 2, 1, bg)
  const fg = bubble === 'alert' || bubble === 'check' ? '#FFFFFF' : o
  if (bubble === 'question') {
    px(ctx, ox, oy, s, 6, 3, 4, 2, fg)
    px(ctx, ox, oy, s, 8, 5, 2, 2, fg)
    px(ctx, ox, oy, s, 7, 7, 2, 1, fg)
    px(ctx, ox, oy, s, 7, 9, 2, 1, fg)
  } else if (bubble === 'alert') {
    px(ctx, ox, oy, s, 7, 3, 2, 4, fg)
    px(ctx, ox, oy, s, 7, 8, 2, 2, fg)
  } else {
    px(ctx, ox, oy, s, 5, 6, 2, 2, fg)
    px(ctx, ox, oy, s, 7, 7, 2, 2, fg)
    px(ctx, ox, oy, s, 9, 4, 2, 3, fg)
  }
}

const PORTRAIT_SIZES: Record<PixelPortraitKind, number> = { icon: 16, portrait: 24, bust: 32 }
const urlCache = new Map<string, string>()

export const blueprintPeople: PixelPeople = {
  artVersion: 'blueprint-m1-v1',
  mascotIds: BOT_MASCOT_IDS,
  bubbleSize: 16,
  portraitSize: (kind) => PORTRAIT_SIZES[kind],

  drawPortrait(ctx, spec, kind, x, y, scale) {
    const style = characterStyleFor(spec.mascotId)
    if (kind === 'bust') {
      drawBustSprite(ctx, style, x, y, scale)
      return
    }
    const unit = PORTRAIT_SIZES[kind] / 32
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(unit, unit)
    drawBustSprite(ctx, style, 0, 0, scale)
    ctx.restore()
  },

  portraitUrl(spec: PixelPersonSpec, kind: PixelPortraitKind, scale: number): string {
    const safeScale = Math.max(1, Math.floor(scale))
    const key = `${spec.mascotId}:${spec.outfit ?? ''}:${kind}:${safeScale}:${this.artVersion}`
    const cached = urlCache.get(key)
    if (cached) {
      return cached
    }
    const side = PORTRAIT_SIZES[kind]
    const canvas = document.createElement('canvas')
    canvas.width = side * safeScale
    canvas.height = side * safeScale
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingEnabled = false
      this.drawPortrait(ctx, spec, kind, 0, 0, safeScale)
    }
    const url = canvas.toDataURL('image/png')
    urlCache.set(key, url)
    return url
  },

  seatedSize: (view) => (view === 'front' ? { width: 24, height: 32 } : { width: 24, height: 34 }),
  poseFrames: (pose) => (pose === 'typing' || pose === 'idle' ? 2 : 1),
  drawSeated: (ctx, spec, pose, frame, view, x, y, scale) => {
    drawSeatedSprite(ctx, characterStyleFor(spec.mascotId), pose, frame, view, x, y, scale)
  },
  bubbleFrames: () => 1,
  drawBubble: (ctx, bubble, _frame, x, y, scale) => {
    drawBubbleSprite(ctx, bubble, x, y, scale)
  }
}
