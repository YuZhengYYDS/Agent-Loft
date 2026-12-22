// Sky-blue/periwinkle-teal pixel megaphone `help` reaction cue (20 ticks = 2.0s, strictly inside seat.hit).
import layoutsData from '../../../assets/pixel-tower/scene-layouts.json'
import type { FloorScene } from './tower-scene-contract'
import { sceneColor, type SceneTheme } from './tower-scene-palette'
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'

export type HelpCueAnchor = {
  readonly x: number
  readonly y: number
  readonly facing: 'left' | 'right'
}

export const HELP_CUE_DURATION = 20

/** Exact art-pixel bounding box enclosing all 20 animation frames of the `help` cue. */
export const HELP_CUE_BOX_SIZE = { width: 16, height: 15 } as const

const REGULAR_DRAW = layoutsData.regularSeatsDraw
const COMMANDER_DRAW = layoutsData.commanderDraw

const HELP_BOB_OFFSET: readonly number[] = [
  3, 2, 1, 1, 2, 2, 3, 2, 2, 1, 1, 2, 2, 3, 2, 2, 1, 1, 1, 0
]

// 16x12 sky-blue/periwinkle-teal rounded stadium pill with cobalt megaphone + dual signal wave arcs (zero text).
const HELP_PILL_ROWS: readonly string[] = [
  '...OOOOOOOOOO...',
  '.OOBBWWWWWWBBOO.',
  'OBLLLLLLDLLLLLBO',
  'OLLLLLLNDLLL2LLO',
  'OLLDNNWTDL1LL2LO',
  'OLLDDNNTDLL1L2LO',
  'OLLDDDDNDL1LL2LO',
  'OLLLLDLNDLLL2LLO',
  'OLLLLLDLDSSSSSBO',
  'OBSSSSSSSSSSSSBO',
  '.OOBBBBBBBBBBOO.',
  '...OOOOOOOOOO...'
]

/** Desk-side upper-flank anchor inside seat.hit, strictly clear of status bubble & all 44x12 plate zones. */
export function resolveHelpCueAnchor(
  scene: FloorScene,
  seat: TowerSeatIndex | 'commander'
): HelpCueAnchor | null {
  if (scene.kind === 'commander') {
    if (seat !== 'commander') {
      return null
    }
    return { x: 178, y: COMMANDER_DRAW.bubbleY + 1, facing: 'left' }
  }
  if (seat === 'commander') {
    return null
  }
  const spec = REGULAR_DRAW[seat]
  if (!spec) {
    return null
  }
  const isRight = spec.facing === 'right'
  const x = isRight ? spec.bubbleX + 19 : spec.bubbleX - 3 - HELP_CUE_BOX_SIZE.width
  return { x, y: spec.bubbleY + 1, facing: isRight ? 'right' : 'left' }
}

export function drawHelpCue(
  ctx: CanvasRenderingContext2D,
  anchor: HelpCueAnchor,
  step: number,
  scale: number,
  theme: SceneTheme
): void {
  const clamped = Math.max(0, Math.min(HELP_CUE_DURATION - 1, step))
  const bob = HELP_BOB_OFFSET[clamped] ?? 1
  const alpha =
    clamped === 0 ? 0.78 : clamped === 17 ? 0.85 : clamped === 18 ? 0.55 : clamped === 19 ? 0.3 : 1
  const outerPhase = clamped % 6 >= 3
  const palette: Readonly<Record<string, string>> = {
    O: sceneColor('O'),
    B: theme === 'dark' ? '#68B4F2' : '#5AA8E8',
    L: '#EAF6FF',
    S: '#C5E5FC',
    W: '#FFFFFF',
    N: '#2E6DA4',
    D: '#1B4B7A',
    T: '#2AA8B5',
    '1': outerPhase ? '#4A9CE0' : '#1E9AA8',
    '2': outerPhase ? '#1F5D99' : '#7BC2F0'
  }
  const pillY = anchor.y + bob
  const mirror = anchor.facing === 'left'

  ctx.save()
  ctx.globalAlpha = alpha
  for (let row = 0; row < HELP_PILL_ROWS.length; row++) {
    const line = HELP_PILL_ROWS[row]
    for (let col = 0; col < line.length; col++) {
      const ch = line[col]
      if (ch === '.') {
        continue
      }
      const color = palette[ch]
      if (!color) {
        continue
      }
      const dx = mirror ? line.length - 1 - col : col
      ctx.fillStyle = color
      ctx.fillRect((anchor.x + dx) * scale, (pillY + row) * scale, scale, scale)
    }
  }
  // Subtle top-shoulder signal ping on outer-wave pulse ticks (always stays inside 16x15 bbox).
  if (outerPhase && bob >= 1 && clamped < 18) {
    const sx = mirror ? anchor.x + 2 : anchor.x + 12
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(sx * scale, (pillY - 1) * scale, scale, scale)
    ctx.fillStyle = '#7FD0FA'
    ctx.fillRect((sx + 1) * scale, (pillY - 1) * scale, scale, scale)
  }
  ctx.restore()
}
