// The original pixel characters every bot picture is drawn from: one library for lists, badges and the office.
import type { BotMascotId } from '../../../../shared/bot-avatar'
import type { BotAvatarOutfit } from '../../../../shared/bots/bot-avatar-outfit'

/** One character as stored on a bot: its id and what it wears. The same spec draws the same person in every view. */
export type PixelPersonSpec = { mascotId: BotMascotId; outfit: BotAvatarOutfit | null }

/** icon: head only, for small list tiles. portrait: head and shoulders, the ID photo. bust: half body, the badge photo. */
export type PixelPortraitKind = 'icon' | 'portrait' | 'bust'

export type PixelPose =
  | 'idle'
  | 'typing'
  | 'thinking'
  | 'waiting'
  | 'raise-hand'
  | 'reading'
  | 'cheer'
  | 'slump'
  | 'stopped'
  | 'away'

/** left and right are the side views at a regular desk; front is the commander behind the big desk. */
export type PixelView = 'left' | 'right' | 'front'

export type PixelBubble =
  | 'question'
  | 'alert'
  | 'check'
  | 'hourglass'
  | 'thought'
  | 'stop'
  | 'sleep'
  | 'letter'
  | 'file'

/**
 * Everything here is synchronous and ready as soon as the module is imported: the art ships inside the bundle.
 * Sizes are in art pixels. `scale` is canvas pixels per art pixel and must be a whole number, so nothing is ever blurred.
 */
export type PixelPeople = {
  /** Changes whenever any sprite changes; belongs in every cache key built on these drawings. */
  readonly artVersion: string
  /** Every id this library draws: all of BOT_MASCOT_IDS, retired ones included. */
  readonly mascotIds: readonly BotMascotId[]

  /** Side of the square sprite. */
  portraitSize(kind: PixelPortraitKind): number
  /** Draws on a transparent background with the top-left at (x, y). */
  drawPortrait(
    ctx: CanvasRenderingContext2D,
    spec: PixelPersonSpec,
    kind: PixelPortraitKind,
    x: number,
    y: number,
    scale: number
  ): void
  /** The same drawing as a PNG data URL, cached by spec, kind, scale and artVersion. */
  portraitUrl(spec: PixelPersonSpec, kind: PixelPortraitKind, scale: number): string

  seatedSize(view: PixelView): { width: number; height: number }
  /** How many frames the pose loops through; 1 for a still pose. */
  poseFrames(pose: PixelPose): number
  /** The person alone, without chair or desk, top-left at (x, y). */
  drawSeated(
    ctx: CanvasRenderingContext2D,
    spec: PixelPersonSpec,
    pose: PixelPose,
    frame: number,
    view: PixelView,
    x: number,
    y: number,
    scale: number
  ): void

  /** Side of the square status bubble. */
  readonly bubbleSize: number
  bubbleFrames(bubble: PixelBubble): number
  drawBubble(
    ctx: CanvasRenderingContext2D,
    bubble: PixelBubble,
    frame: number,
    x: number,
    y: number,
    scale: number
  ): void
}
