// Original synchronous 16-bit pixel character library for Living Pixel Tower (M2: 32 chars, 9 outfits, 10 poses, 9 bubbles).
import { BOT_MASCOT_IDS, type BotMascotId } from '../../../../shared/bot-avatar'
import { wornBotOutfit } from '../../../../shared/bots/bot-avatar-outfit'
import type {
  PixelBubble,
  PixelPeople,
  PixelPersonSpec,
  PixelPortraitKind,
  PixelPose,
  PixelView
} from './pixel-people-contract'
import {
  ALL_DESIGNED_MASCOT_IDS,
  ART_VERSION,
  BUBBLES,
  BUBBLE_SIZE,
  BUST_BASES,
  FRONT_ARMS,
  HAIR_BUST,
  HAIR_ICON,
  HAIR_PORTRAIT,
  HAIR_SEATED_RIGHT,
  ICON_BASES,
  OUTFITS,
  OUTLINE_HEX,
  PALETTE,
  PORTRAIT_BASES,
  PORTRAIT_SIZES,
  POSES,
  ROSTER,
  SEATED_FRONT_HEADS,
  SEATED_FRONT_SIZE,
  SEATED_FRONT_TORSOS,
  SEATED_RIGHT_HEADS,
  SEATED_RIGHT_TORSOS,
  SEATED_SIDE_SIZE,
  SIDE_ARMS,
  type OutfitSpec,
  type PoseFrameSpec,
  type RosterEntry
} from './pixel-people-data'
import {
  BoundedCache,
  applyPixelOutline,
  blitPixelCanvas,
  createPixelCanvas,
  drawIndexedLayer,
  rasterizeSprite
} from './pixel-sprite-decode'

const spriteCache = new BoundedCache<HTMLCanvasElement>(512)
const urlCache = new BoundedCache<string>(256)

function resolveEntry(mascotId: string): RosterEntry {
  return ROSTER[mascotId] ?? ROSTER.R3
}

function resolveOutfit(stored: string | null | undefined): OutfitSpec | null {
  const id = wornBotOutfit(stored)
  return id ? (OUTFITS[id] ?? null) : null
}

function resolvePose(pose: PixelPose): readonly PoseFrameSpec[] {
  return POSES[pose]?.frames ?? POSES.idle.frames
}

function clampFrame(frame: number, length: number): number {
  return length > 0 ? ((Math.floor(frame) % length) + length) % length : 0
}

function composePortrait(spec: PixelPersonSpec, kind: PixelPortraitKind): HTMLCanvasElement | null {
  const entry = resolveEntry(spec.mascotId)
  const outfitId = wornBotOutfit(spec.outfit) ?? ''
  const key = `${ART_VERSION}|p|${spec.mascotId}|${outfitId}|${kind}`
  const hit = spriteCache.get(key)
  if (hit) {
    return hit
  }

  const size = PORTRAIT_SIZES[kind]
  const canvas = createPixelCanvas(size, size)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return null
  }

  const base =
    kind === 'icon'
      ? ICON_BASES[entry.torsoStyle]
      : kind === 'portrait'
        ? PORTRAIT_BASES[entry.torsoStyle]
        : BUST_BASES[entry.torsoStyle]
  const hair =
    kind === 'icon'
      ? HAIR_ICON[entry.hairStyle]
      : kind === 'portrait'
        ? HAIR_PORTRAIT[entry.hairStyle]
        : HAIR_BUST[entry.hairStyle]
  const outfit = resolveOutfit(outfitId)

  if (base) {
    drawIndexedLayer(ctx, base, PALETTE, entry.colors)
  }
  if (outfit) {
    const torso =
      kind === 'icon'
        ? outfit.iconTorso
        : kind === 'portrait'
          ? outfit.portraitTorso
          : outfit.bustTorso
    drawIndexedLayer(ctx, torso, PALETTE, entry.colors)
  }
  if (hair) {
    const clipY = outfit ? outfit.crownClipY[kind] : 0
    drawIndexedLayer(ctx, hair, PALETTE, entry.colors, undefined, 0, 0, clipY)
  }
  if (outfit) {
    const head =
      kind === 'icon'
        ? outfit.iconHead
        : kind === 'portrait'
          ? outfit.portraitHead
          : outfit.bustHead
    drawIndexedLayer(ctx, head, PALETTE, entry.colors)
  }

  applyPixelOutline(canvas, OUTLINE_HEX)
  spriteCache.set(key, canvas)
  return canvas
}

function composeSeated(
  spec: PixelPersonSpec,
  pose: PixelPose,
  frame: number,
  view: PixelView
): HTMLCanvasElement | null {
  const entry = resolveEntry(spec.mascotId)
  const outfitId = wornBotOutfit(spec.outfit) ?? ''
  const frames = resolvePose(pose)
  const fIdx = clampFrame(frame, frames.length)
  const isFront = view === 'front'
  const key = `${ART_VERSION}|s|${spec.mascotId}|${outfitId}|${isFront ? 'f' : 'r'}|${pose}|${fIdx}`
  const hit = spriteCache.get(key)
  if (hit) {
    return hit
  }

  const fSpec = frames[fIdx]
  const dims = isFront ? SEATED_FRONT_SIZE : SEATED_SIDE_SIZE
  const canvas = createPixelCanvas(dims.width, dims.height)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return null
  }

  const outfit = resolveOutfit(outfitId)
  const torso = isFront
    ? SEATED_FRONT_TORSOS[entry.torsoStyle]
    : SEATED_RIGHT_TORSOS[entry.torsoStyle]
  if (torso) {
    drawIndexedLayer(ctx, torso, PALETTE, entry.colors)
  }
  if (outfit) {
    drawIndexedLayer(
      ctx,
      isFront ? outfit.seatedFrontTorso : outfit.seatedRightTorso,
      PALETTE,
      entry.colors
    )
  }

  const headDx = isFront ? fSpec.frontDx : fSpec.sideDx
  const headDy = isFront ? 2 + fSpec.frontDy : fSpec.sideDy
  const head = isFront
    ? (SEATED_FRONT_HEADS[fSpec.expr] ?? SEATED_FRONT_HEADS.normal)
    : (SEATED_RIGHT_HEADS[fSpec.expr] ?? SEATED_RIGHT_HEADS.normal)
  drawIndexedLayer(ctx, head, PALETTE, entry.colors, undefined, headDx, headDy)

  const hair = isFront ? HAIR_PORTRAIT[entry.hairStyle] : HAIR_SEATED_RIGHT[entry.hairStyle]
  if (hair) {
    const clipY = outfit
      ? isFront
        ? outfit.crownClipY.portrait
        : outfit.crownClipY.seatedRight
      : 0
    drawIndexedLayer(ctx, hair, PALETTE, entry.colors, undefined, headDx, headDy, clipY)
  }
  if (outfit) {
    drawIndexedLayer(
      ctx,
      isFront ? outfit.portraitHead : outfit.seatedRightHead,
      PALETTE,
      entry.colors,
      undefined,
      headDx,
      headDy
    )
  }

  const arm = isFront ? FRONT_ARMS[fSpec.frontArm] : SIDE_ARMS[fSpec.sideArm]
  if (arm) {
    drawIndexedLayer(ctx, arm, PALETTE, entry.colors)
  }

  applyPixelOutline(canvas, OUTLINE_HEX)
  spriteCache.set(key, canvas)
  return canvas
}

function bubbleCanvas(bubble: PixelBubble, frame: number): HTMLCanvasElement | null {
  const frames = BUBBLES[bubble] ?? BUBBLES.question
  if (!frames || frames.length === 0) {
    return null
  }
  const fIdx = clampFrame(frame, frames.length)
  const key = `${ART_VERSION}|b|${bubble}|${fIdx}`
  const hit = spriteCache.get(key)
  if (hit) {
    return hit
  }
  const canvas = rasterizeSprite(frames[fIdx], PALETTE)
  spriteCache.set(key, canvas)
  return canvas
}

export { ALL_DESIGNED_MASCOT_IDS }

export const pixelPeople: PixelPeople = {
  artVersion: ART_VERSION,
  mascotIds: BOT_MASCOT_IDS,

  portraitSize(kind: PixelPortraitKind): number {
    return PORTRAIT_SIZES[kind]
  },

  drawPortrait(ctx, spec, kind, x, y, scale): void {
    const src = composePortrait(spec, kind)
    if (src) {
      blitPixelCanvas(ctx, src, x, y, scale, false)
    }
  },

  portraitUrl(spec, kind, scale): string {
    const s = Math.max(1, Math.round(scale))
    const outfitId = wornBotOutfit(spec.outfit) ?? ''
    const key = `${ART_VERSION}|${spec.mascotId}|${outfitId}|${kind}|${s}`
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

  seatedSize(view): { width: number; height: number } {
    return view === 'front'
      ? { width: SEATED_FRONT_SIZE.width, height: SEATED_FRONT_SIZE.height }
      : { width: SEATED_SIDE_SIZE.width, height: SEATED_SIDE_SIZE.height }
  },

  poseFrames(pose): number {
    return resolvePose(pose).length
  },

  drawSeated(ctx, spec, pose, frame, view, x, y, scale): void {
    const src = composeSeated(spec, pose, frame, view)
    if (!src) {
      return
    }
    if (pose === 'away') {
      ctx.save()
      ctx.globalAlpha *= 0.66
      blitPixelCanvas(ctx, src, x, y, scale, view === 'left')
      ctx.restore()
      return
    }
    blitPixelCanvas(ctx, src, x, y, scale, view === 'left')
  },

  bubbleSize: BUBBLE_SIZE,

  bubbleFrames(bubble): number {
    return BUBBLES[bubble]?.length ?? 1
  },

  drawBubble(ctx, bubble, frame, x, y, scale): void {
    const src = bubbleCanvas(bubble, frame)
    if (src) {
      blitPixelCanvas(ctx, src, x, y, scale, false)
    }
  }
}

export type { BotMascotId }
