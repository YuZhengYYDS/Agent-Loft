// Strictly event-driven desk reaction cues (letter-in/out, file-in/out, celebrate, help) and mini courier sprites.
import layoutsData from '../../../assets/pixel-tower/scene-layouts.json'
import type { FloorScene, SceneCue, ScenePoint } from './tower-scene-contract'
import {
  drawHelpCue,
  HELP_CUE_BOX_SIZE,
  HELP_CUE_DURATION,
  resolveHelpCueAnchor,
  type HelpCueAnchor
} from './tower-scene-cue-help'
import { sceneColor, type SceneTheme } from './tower-scene-palette'
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'

export { HELP_CUE_BOX_SIZE, resolveHelpCueAnchor, type HelpCueAnchor }

export type ActiveCue = {
  readonly seat: TowerSeatIndex | 'commander'
  readonly cue: SceneCue
  readonly step: number
  readonly memberId?: string
}

/** Returns the current occupant's memberId at `seat`, or null when empty or mismatched with floor kind. */
export function resolveSeatMemberId(
  scene: FloorScene,
  seat: TowerSeatIndex | 'commander'
): string | null {
  if (scene.kind === 'commander') {
    return seat === 'commander' ? (scene.commander?.memberId ?? null) : null
  }
  if (seat === 'commander') {
    return null
  }
  return scene.seats[seat]?.memberId ?? null
}

/** Keeps only cues whose seat is still occupied by the same triggering memberId. */
export function pruneStaleCues(cues: readonly ActiveCue[], scene: FloorScene): ActiveCue[] {
  return cues.filter((item) => {
    const occupant = resolveSeatMemberId(scene, item.seat)
    if (occupant === null) {
      return false
    }
    return item.memberId === undefined || item.memberId === occupant
  })
}

export const CUE_DURATION: Readonly<Record<SceneCue, number>> = {
  'letter-in': 9,
  'letter-out': 9,
  'file-in': 9,
  'file-out': 9,
  celebrate: 15,
  help: HELP_CUE_DURATION
}

const ANCHORS = layoutsData.anchors

const CONFETTI_OFFSETS: readonly [number, number, number, number, string][] = [
  [-15, -18, -5, -12, '#FFE97D'],
  [-10, -24, -3, -15, '#FA9F92'],
  [-4, -27, -1, -16, '#8CE084'],
  [2, -26, 1, -16, '#A6D6FA'],
  [8, -23, 3, -14, '#BE9CF0'],
  [14, -18, 5, -11, '#FFE97D'],
  [-12, -12, -5, -7, '#A6D6FA'],
  [11, -12, 5, -7, '#FA9F92'],
  [-6, -15, -2, -9, '#FFE97D'],
  [6, -16, 2, -10, '#8CE084']
]

/** Crisp 10x7 pixel sealed envelope sprite with purple wax seal (zero text!). */
export function drawMiniLetter(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  _theme: SceneTheme
): void {
  const x = Math.round(cx - 5)
  const y = Math.round(cy - 3)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(x * scale, y * scale, 10 * scale, 7 * scale)
  ctx.fillStyle = '#FFFDF8'
  ctx.fillRect((x + 1) * scale, (y + 1) * scale, 8 * scale, 5 * scale)
  ctx.fillStyle = '#E8D7B9'
  ctx.fillRect((x + 1) * scale, (y + 5) * scale, 8 * scale, scale)
  ctx.fillStyle = sceneColor('o')
  ctx.fillRect((x + 2) * scale, (y + 2) * scale, scale, scale)
  ctx.fillRect((x + 7) * scale, (y + 2) * scale, scale, scale)
  ctx.fillRect((x + 3) * scale, (y + 3) * scale, scale, scale)
  ctx.fillRect((x + 6) * scale, (y + 3) * scale, scale, scale)
  ctx.fillStyle = '#7C62B8'
  ctx.fillRect((x + 4) * scale, (y + 3) * scale, 2 * scale, 2 * scale)
  ctx.fillStyle = '#BE9CF0'
  ctx.fillRect((x + 4) * scale, (y + 3) * scale, scale, scale)
}

/** Crisp 8x10 pixel folded document sheet sprite (zero text!). */
export function drawMiniFile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  _theme: SceneTheme
): void {
  const x = Math.round(cx - 4)
  const y = Math.round(cy - 5)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(x * scale, y * scale, 6 * scale, scale)
  ctx.fillRect(x * scale, (y + 1) * scale, 7 * scale, scale)
  ctx.fillRect(x * scale, (y + 2) * scale, 8 * scale, 8 * scale)
  ctx.fillStyle = '#FFFDF8'
  ctx.fillRect((x + 1) * scale, (y + 1) * scale, 5 * scale, 8 * scale)
  ctx.fillRect((x + 6) * scale, (y + 3) * scale, scale, 6 * scale)
  ctx.fillStyle = '#D7C29E'
  ctx.fillRect((x + 5) * scale, (y + 2) * scale, 2 * scale, scale)
  ctx.fillStyle = '#598EC9'
  ctx.fillRect((x + 2) * scale, (y + 4) * scale, 4 * scale, scale)
  ctx.fillStyle = '#70B2A9'
  ctx.fillRect((x + 2) * scale, (y + 6) * scale, 3 * scale, scale)
}

/** Crisp 4-point pixel sparkle burst around (cx, cy). */
export function drawPixelSparkle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  scale: number,
  color: string
): void {
  const rx = Math.round(cx)
  const ry = Math.round(cy)
  ctx.fillStyle = color
  ctx.fillRect((rx - radius) * scale, ry * scale, scale, scale)
  ctx.fillRect((rx + radius) * scale, ry * scale, scale, scale)
  ctx.fillRect(rx * scale, (ry - radius) * scale, scale, scale)
  ctx.fillRect(rx * scale, (ry + radius) * scale, scale, scale)
  if (radius >= 4) {
    const d = Math.max(2, Math.round(radius * 0.65))
    ctx.fillRect((rx - d) * scale, (ry - d) * scale, scale, scale)
    ctx.fillRect((rx + d) * scale, (ry - d) * scale, scale, scale)
    ctx.fillRect((rx - d) * scale, (ry + d) * scale, scale, scale)
    ctx.fillRect((rx + d) * scale, (ry + d) * scale, scale, scale)
  }
}

function resolveDeskAnchor(
  scene: FloorScene,
  seat: TowerSeatIndex | 'commander'
): ScenePoint | null {
  if (scene.kind === 'commander') {
    return seat === 'commander' ? ANCHORS.commanderSeat.desk : null
  }
  if (seat === 'commander') {
    return null
  }
  return ANCHORS.regularSeats[seat]?.desk ?? null
}

function paintSingleCue(
  ctx: CanvasRenderingContext2D,
  anchor: ScenePoint,
  cue: Exclude<SceneCue, 'help'>,
  step: number,
  scale: number,
  theme: SceneTheme
): void {
  if (cue === 'celebrate') {
    const maxStep = CUE_DURATION.celebrate
    const t = Math.min(1, step / Math.max(1, maxStep - 1))
    const alpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3)
    ctx.save()
    ctx.globalAlpha = alpha
    const rise = Math.sin(t * Math.PI) * 7
    const spread = 0.35 + t * 0.85
    for (const [ox, oy, dx, dy, color] of CONFETTI_OFFSETS) {
      const px = Math.round(anchor.x + ox * spread + dx * t * 0.5)
      const py = Math.round(anchor.y + oy * spread + dy * t * 0.35 - rise + t * t * 9)
      ctx.fillStyle = sceneColor('O')
      ctx.fillRect((px - 1) * scale, (py - 1) * scale, 4 * scale, 4 * scale)
      ctx.fillStyle = color
      ctx.fillRect(px * scale, py * scale, 2 * scale, 2 * scale)
    }
    if (step < 8) {
      drawPixelSparkle(ctx, anchor.x, anchor.y - 16, 4 + Math.floor(step / 2), scale, '#FFE97D')
    }
    ctx.restore()
    return
  }

  const isIn = cue === 'letter-in' || cue === 'file-in'
  const isLetter = cue === 'letter-in' || cue === 'letter-out'
  const sparkleColor = isLetter ? '#FFE97D' : '#A6D6FA'
  const t = Math.min(1, step / 8)

  ctx.save()
  if (isIn) {
    const dropY = Math.round(anchor.y - 12 * (1 - Math.min(1, t * 1.45)))
    ctx.globalAlpha = step >= 7 ? 0.55 : 1
    if (isLetter) {
      drawMiniLetter(ctx, anchor.x, dropY, scale, theme)
    } else {
      drawMiniFile(ctx, anchor.x, dropY, scale, theme)
    }
    if (step >= 4 && step <= 8) {
      drawPixelSparkle(ctx, anchor.x, anchor.y - 1, 3 + (step - 4), scale, sparkleColor)
    }
  } else {
    const liftY = Math.round(anchor.y - 2 - t * 13)
    ctx.globalAlpha = Math.max(0.15, 1 - t * 0.85)
    if (isLetter) {
      drawMiniLetter(ctx, anchor.x, liftY, scale, theme)
    } else {
      drawMiniFile(ctx, anchor.x, liftY, scale, theme)
    }
    if (step >= 1 && step <= 5) {
      drawPixelSparkle(ctx, anchor.x, liftY + 6, 2 + (step % 3), scale, sparkleColor)
    }
  }
  ctx.restore()
}

export function paintFloorCues(
  ctx: CanvasRenderingContext2D,
  scene: FloorScene,
  scale: number,
  theme: SceneTheme,
  cues: readonly ActiveCue[] | undefined
): void {
  if (!cues || cues.length === 0) {
    return
  }
  for (const item of cues) {
    const occupant = resolveSeatMemberId(scene, item.seat)
    if (occupant === null || (item.memberId !== undefined && item.memberId !== occupant)) {
      continue
    }
    if (item.cue === 'help') {
      const helpAnchor = resolveHelpCueAnchor(scene, item.seat)
      if (helpAnchor) {
        drawHelpCue(ctx, helpAnchor, item.step, scale, theme)
      }
      continue
    }
    const anchor = resolveDeskAnchor(scene, item.seat)
    if (!anchor) {
      continue
    }
    paintSingleCue(ctx, anchor, item.cue, item.step, scale, theme)
  }
}
