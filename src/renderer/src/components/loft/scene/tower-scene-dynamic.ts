// Regular floor dynamic painter: workstations, phase-staggered characters, 3s cheer->idle, steam, monitors & bubbles.
import layoutsData from '../../../assets/pixel-tower/scene-layouts.json'
import { pixelPeople } from '../../../lib/pixel-people/pixel-people'
import type { PixelBubble, PixelPose } from '../../../lib/pixel-people/pixel-people-contract'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'
import { drawCoffeeSteam, drawMonitorAmbient } from './tower-scene-ambient'
import { drawSelectionGlow, getSceneSprite, type SceneTheme } from './tower-scene-palette'
import type { RegularFloorScene, ScenePerson } from './tower-scene-contract'

export type RegularSeatDrawSpec = {
  readonly facing: 'left' | 'right'
  readonly emptyChairX?: number
  readonly emptyChairY?: number
  readonly chairX: number
  readonly chairY: number
  readonly personX: number
  readonly personY: number
  readonly deskX: number
  readonly deskY: number
  readonly monitorX: number
  readonly monitorY: number
  readonly keyboardX: number
  readonly keyboardY: number
  readonly prop: 'mug' | 'penCup'
  readonly propX: number
  readonly propY: number
  readonly bubbleX: number
  readonly bubbleY: number
}

export type DynamicPaintOptions = {
  readonly animate?: boolean
  readonly completedSince?: ReadonlyMap<string, number>
  readonly hideAllPeople?: boolean
  readonly hiddenSeat?: number | 'commander'
  readonly highlightSeat?: number | 'commander'
  readonly visibleSeats?: readonly boolean[]
  readonly seatDropY?: readonly number[]
  readonly commanderDropY?: number
}

export const REGULAR_DRAW: readonly RegularSeatDrawSpec[] = layoutsData.regularSeatsDraw.map(
  (seat): RegularSeatDrawSpec => ({
    ...seat,
    facing: seat.facing === 'left' ? 'left' : 'right',
    prop: seat.prop === 'penCup' ? 'penCup' : 'mug'
  })
)
const CHEER_DURATION_TICKS = 30

const STATUS_POSE: Readonly<Record<TowerStatus, PixelPose>> = {
  idle: 'idle',
  running: 'typing',
  thinking: 'thinking',
  waiting: 'waiting',
  'needs-input': 'raise-hand',
  reviewing: 'reading',
  completed: 'cheer',
  failed: 'slump',
  cancelled: 'stopped',
  offline: 'away'
}

const STATUS_BUBBLE: Readonly<Partial<Record<TowerStatus, PixelBubble>>> = {
  'needs-input': 'question',
  failed: 'alert',
  completed: 'check',
  waiting: 'hourglass',
  thinking: 'thought',
  cancelled: 'stop',
  offline: 'sleep'
}

function hashMemberPhase(memberId: string): number {
  let h = 0
  for (let i = 0; i < memberId.length; i++) {
    h = (h * 31 + memberId.charCodeAt(i)) & 0x7fffffff
  }
  return h % 37
}

export function drawSprite(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  scale: number,
  theme: SceneTheme
): void {
  const spr = getSceneSprite(name, theme)
  if (!spr) {
    return
  }
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(spr, x * scale, y * scale, spr.width * scale, spr.height * scale)
}

export function drawDeskShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number
): void {
  ctx.fillStyle = 'rgba(56, 34, 24, 0.24)'
  ctx.fillRect((x + 1) * scale, y * scale, (w - 2) * scale, h * scale)
}

function resolveMemberPose(
  person: ScenePerson,
  tick: number,
  opts?: DynamicPaintOptions
): PixelPose {
  if (person.status === 'completed') {
    if (!opts?.animate) {
      return 'idle'
    }
    const started = opts.completedSince?.get(person.memberId) ?? 0
    if (tick - started >= CHEER_DURATION_TICKS) {
      return 'idle'
    }
    return 'cheer'
  }
  return STATUS_POSE[person.status]
}

export function drawSeatedPerson(
  ctx: CanvasRenderingContext2D,
  person: ScenePerson,
  view: 'left' | 'right' | 'front',
  x: number,
  y: number,
  scale: number,
  tick: number,
  opts?: DynamicPaintOptions
): void {
  const pose = resolveMemberPose(person, tick, opts)
  const frames = pixelPeople.poseFrames(pose)
  const phase = tick > 0 ? hashMemberPhase(person.memberId) : 0
  const divisor = pose === 'typing' ? 2 : pose === 'idle' ? 4 : 3
  const frame = tick > 0 && frames > 1 ? Math.floor((tick + phase) / divisor) % frames : 0
  pixelPeople.drawSeated(ctx, person.person, pose, frame, view, x * scale, y * scale, scale)
}

export function drawStatusBubble(
  ctx: CanvasRenderingContext2D,
  person: ScenePerson,
  x: number,
  y: number,
  scale: number,
  tick: number
): void {
  const bubble = STATUS_BUBBLE[person.status]
  if (!bubble) {
    return
  }
  const frames = pixelPeople.bubbleFrames(bubble)
  const phase = tick > 0 ? hashMemberPhase(person.memberId) : 0
  const frame = tick > 0 && frames > 1 ? Math.floor((tick + phase) / 4) % frames : 0
  pixelPeople.drawBubble(ctx, bubble, frame, x * scale, y * scale, scale)
}

function drawRegularSeat(
  ctx: CanvasRenderingContext2D,
  seatIdx: number,
  spec: RegularSeatDrawSpec,
  person: ScenePerson | null,
  scale: number,
  theme: SceneTheme,
  tick: number,
  opts?: DynamicPaintOptions
): void {
  if (opts?.visibleSeats && !opts.visibleSeats[seatIdx]) {
    return
  }
  const dy = opts?.seatDropY?.[seatIdx] ?? 0
  const effectivePerson = opts?.hideAllPeople || opts?.hiddenSeat === seatIdx ? null : person
  const isRight = spec.facing === 'right'
  const glowCx = isRight ? spec.deskX + 18 : spec.deskX + 34
  const glowCy = spec.deskY + 19

  if (effectivePerson?.selected || opts?.highlightSeat === seatIdx) {
    drawSelectionGlow(ctx, glowCx, glowCy, 40, 8, scale, theme)
  }

  drawDeskShadow(ctx, spec.deskX + 1, spec.deskY + 21, 50, 4, scale)
  const cx = effectivePerson ? spec.chairX : (spec.emptyChairX ?? spec.chairX)
  const cy = (effectivePerson ? spec.chairY : (spec.emptyChairY ?? spec.chairY)) + dy
  drawDeskShadow(ctx, cx + 2, cy + 31, effectivePerson ? 20 : 18, 4, scale)

  const screenOn = effectivePerson === null || effectivePerson.status !== 'offline'
  const monitorSprite = isRight
    ? screenOn
      ? 'monitorLeftOn'
      : 'monitorLeftOff'
    : screenOn
      ? 'monitorRightOn'
      : 'monitorRightOff'

  if (!effectivePerson) {
    drawSprite(ctx, 'desk1f', spec.deskX, spec.deskY + dy, scale, theme)
    drawSprite(ctx, monitorSprite, spec.monitorX, spec.monitorY + dy, scale, theme)
    drawMonitorAmbient(
      ctx,
      spec.monitorX,
      spec.monitorY + dy,
      false,
      null,
      scale,
      theme,
      tick,
      seatIdx * 7
    )
    drawSprite(ctx, 'keyboard', spec.keyboardX, spec.keyboardY + dy, scale, theme)
    drawSprite(ctx, spec.prop, spec.propX, spec.propY + dy, scale, theme)
    if (spec.prop === 'mug' && dy === 0) {
      drawCoffeeSteam(ctx, spec.propX, spec.propY, scale, tick, seatIdx * 5)
    }
    if (spec.emptyChairX !== undefined && spec.emptyChairY !== undefined) {
      drawSprite(ctx, 'chairBack', spec.emptyChairX, spec.emptyChairY + dy, scale, theme)
    } else {
      drawSprite(
        ctx,
        isRight ? 'chairRight' : 'chairLeft',
        spec.chairX,
        spec.chairY + dy,
        scale,
        theme
      )
    }
    return
  }

  drawSprite(ctx, isRight ? 'chairRight' : 'chairLeft', spec.chairX, spec.chairY + dy, scale, theme)
  drawSprite(ctx, 'desk1f', spec.deskX, spec.deskY + dy, scale, theme)
  drawSprite(ctx, monitorSprite, spec.monitorX, spec.monitorY + dy, scale, theme)
  drawMonitorAmbient(
    ctx,
    spec.monitorX,
    spec.monitorY + dy,
    false,
    effectivePerson,
    scale,
    theme,
    tick,
    seatIdx * 7
  )
  drawSprite(ctx, 'keyboard', spec.keyboardX, spec.keyboardY + dy, scale, theme)
  drawSprite(ctx, spec.prop, spec.propX, spec.propY + dy, scale, theme)
  if (spec.prop === 'mug' && dy === 0) {
    drawCoffeeSteam(ctx, spec.propX, spec.propY, scale, tick, seatIdx * 5)
  }
  drawSeatedPerson(
    ctx,
    effectivePerson,
    spec.facing,
    spec.personX,
    spec.personY + dy,
    scale,
    tick,
    opts
  )
  drawStatusBubble(ctx, effectivePerson, spec.bubbleX, spec.bubbleY + dy, scale, tick)
}

export function paintRegularDynamic(
  ctx: CanvasRenderingContext2D,
  scene: RegularFloorScene,
  scale: number,
  theme: SceneTheme,
  tick: number,
  opts?: DynamicPaintOptions
): void {
  for (let i = 0; i < REGULAR_DRAW.length; i++) {
    drawRegularSeat(ctx, i, REGULAR_DRAW[i], scene.seats[i] ?? null, scale, theme, tick, opts)
  }
}
