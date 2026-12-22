// Dynamic foreground painter for 256x112 floors: desks, chairs, characters, bubbles, selection, whiteboard notes.
import layoutsData from '../../../assets/pixel-tower/scene-layouts.json'
import { pixelPeople } from '../../../lib/pixel-people/pixel-people'
import type { PixelBubble, PixelPose } from '../../../lib/pixel-people/pixel-people-contract'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'
import { getSceneSprite } from './tower-scene-palette'
import type { CommanderFloorScene, RegularFloorScene, ScenePerson } from './tower-scene-contract'

type RegularSeatDrawSpec = {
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
}

const REGULAR_DRAW = layoutsData.regularSeatsDraw as readonly RegularSeatDrawSpec[]
const COMMANDER_DRAW = layoutsData.commanderDraw
const BOARD_RECT = layoutsData.anchors.commanderBoard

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

function drawSprite(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  scale: number,
  theme: 'light' | 'dark'
): void {
  const spr = getSceneSprite(name, theme)
  if (!spr) {
    return
  }
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(spr, x * scale, y * scale, spr.width * scale, spr.height * scale)
}

function drawDeskShadow(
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

function drawSelectionHalo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number
): void {
  ctx.fillStyle = 'rgba(111, 87, 178, 0.16)'
  ctx.fillRect((x + 1) * scale, (y + 1) * scale, (w - 2) * scale, (h - 2) * scale)
  ctx.fillStyle = '#6F57B2'
  ctx.fillRect((x + 1) * scale, y * scale, (w - 2) * scale, scale)
  ctx.fillRect((x + 1) * scale, (y + h - 1) * scale, (w - 2) * scale, scale)
  ctx.fillRect(x * scale, (y + 1) * scale, scale, (h - 2) * scale)
  ctx.fillRect((x + w - 1) * scale, (y + 1) * scale, scale, (h - 2) * scale)
  ctx.fillStyle = '#B29CEB'
  ctx.fillRect((x + 2) * scale, (y + 1) * scale, (w - 4) * scale, scale)
}

function drawSeatedPerson(
  ctx: CanvasRenderingContext2D,
  person: ScenePerson,
  view: 'left' | 'right' | 'front',
  x: number,
  y: number,
  scale: number,
  tick: number
): void {
  const pose = STATUS_POSE[person.status]
  const frames = pixelPeople.poseFrames(pose)
  const frame = frames > 1 ? tick % frames : 0
  ctx.save()
  if (person.status === 'offline') {
    ctx.globalAlpha = 0.56
  }
  pixelPeople.drawSeated(ctx, person.person, pose, frame, view, x * scale, y * scale, scale)
  ctx.restore()
}

function drawStatusBubble(
  ctx: CanvasRenderingContext2D,
  status: TowerStatus,
  x: number,
  y: number,
  scale: number,
  tick: number
): void {
  const bubble = STATUS_BUBBLE[status]
  if (!bubble) {
    return
  }
  const frames = pixelPeople.bubbleFrames(bubble)
  const frame = frames > 1 ? tick % frames : 0
  pixelPeople.drawBubble(ctx, bubble, frame, x * scale, y * scale, scale)
}

function drawRegularSeat(
  ctx: CanvasRenderingContext2D,
  spec: RegularSeatDrawSpec,
  person: ScenePerson | null,
  scale: number,
  theme: 'light' | 'dark',
  tick: number
): void {
  const isRight = spec.facing === 'right'
  const haloX = isRight ? spec.chairX - 1 : spec.deskX - 1
  const haloW = 64

  // Keep halo tucked snugly under desk/chair footprint so back-row Seat 0 stays clear above Seat 3's head.
  if (person?.selected) {
    drawSelectionHalo(ctx, haloX, spec.deskY + 8, haloW, 10, scale)
  }

  drawDeskShadow(ctx, spec.deskX + 1, spec.deskY + 19, 48, 3, scale)
  const cx = person ? spec.chairX : (spec.emptyChairX ?? spec.chairX)
  const cy = person ? spec.chairY : (spec.emptyChairY ?? spec.chairY)
  drawDeskShadow(ctx, cx + 2, cy + 25, 16, 3, scale)

  const screenOn = person === null || person.status !== 'offline'
  const monitorSprite = isRight
    ? screenOn
      ? 'monitorLeftOn'
      : 'monitorLeftOff'
    : screenOn
      ? 'monitorRightOn'
      : 'monitorRightOff'

  if (!person) {
    drawSprite(ctx, 'desk1f', spec.deskX, spec.deskY, scale, theme)
    drawSprite(ctx, monitorSprite, spec.monitorX, spec.monitorY, scale, theme)
    drawSprite(ctx, 'keyboard', spec.keyboardX, spec.keyboardY, scale, theme)
    drawSprite(ctx, spec.prop, spec.propX, spec.propY, scale, theme)
    if (spec.emptyChairX !== undefined && spec.emptyChairY !== undefined) {
      drawSprite(ctx, 'chairBack', spec.emptyChairX, spec.emptyChairY, scale, theme)
    } else {
      drawSprite(ctx, isRight ? 'chairRight' : 'chairLeft', spec.chairX, spec.chairY, scale, theme)
    }
    return
  }

  drawSprite(ctx, isRight ? 'chairRight' : 'chairLeft', spec.chairX, spec.chairY, scale, theme)
  drawSprite(ctx, 'desk1f', spec.deskX, spec.deskY, scale, theme)
  drawSprite(ctx, monitorSprite, spec.monitorX, spec.monitorY, scale, theme)
  drawSprite(ctx, 'keyboard', spec.keyboardX, spec.keyboardY, scale, theme)
  drawSprite(ctx, spec.prop, spec.propX, spec.propY, scale, theme)
  drawSeatedPerson(ctx, person, spec.facing, spec.personX, spec.personY, scale, tick)

  // Place bubble cleanly in the sunlit aisle above/inward of the character (clear of upper desks & raised hand).
  const bubbleX = isRight ? spec.personX + 14 : spec.personX - 17
  drawStatusBubble(ctx, person.status, bubbleX, spec.personY - 12, scale, tick)
}

export function paintRegularDynamic(
  ctx: CanvasRenderingContext2D,
  scene: RegularFloorScene,
  scale: number,
  theme: 'light' | 'dark',
  tick: number
): void {
  for (let i = 0; i < REGULAR_DRAW.length; i++) {
    drawRegularSeat(ctx, REGULAR_DRAW[i], scene.seats[i] ?? null, scale, theme, tick)
  }
}

function drawWhiteboardNotes(
  ctx: CanvasRenderingContext2D,
  board: CommanderFloorScene['board'],
  scale: number
): void {
  if (!board) {
    return
  }
  // Per-category caps sum to 9 (3x3 grid), guaranteeing every non-zero category stays visible.
  const notes: string[] = []
  const pushNotes = (count: number, color: string, cap: number): void => {
    for (let i = 0; i < Math.min(cap, Math.max(0, count)); i++) {
      notes.push(color)
    }
  }
  pushNotes(board.working, '#8CE084', 3)
  pushNotes(board.needsInput, '#FCE068', 2)
  pushNotes(board.failed, '#FF8C82', 2)
  pushNotes(board.completed, '#A6D6FA', 2)

  const bx = BOARD_RECT.x + 5
  const by = BOARD_RECT.y + 7
  const maxNotes = Math.min(9, notes.length)
  for (let i = 0; i < maxNotes; i++) {
    const nx = bx + (i % 3) * 6
    const ny = by + Math.floor(i / 3) * 7
    ctx.fillStyle = 'rgba(46, 32, 43, 0.22)'
    ctx.fillRect((nx + 1) * scale, (ny + 1) * scale, 5 * scale, 5 * scale)
    ctx.fillStyle = notes[i]
    ctx.fillRect(nx * scale, ny * scale, 5 * scale, 5 * scale)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.fillRect(nx * scale, ny * scale, 5 * scale, scale)
  }
}

export function paintCommanderDynamic(
  ctx: CanvasRenderingContext2D,
  scene: CommanderFloorScene,
  scale: number,
  theme: 'light' | 'dark',
  tick: number
): void {
  const c = COMMANDER_DRAW
  const commander = scene.commander

  if (commander?.selected) {
    drawSelectionHalo(ctx, c.deskX - 3, c.deskY + 25, 110, 16, scale)
  }
  drawDeskShadow(ctx, c.deskX + 2, c.deskY + 36, 100, 4, scale)
  drawSprite(ctx, 'execChair', c.chairX, c.chairY, scale, theme)

  if (commander) {
    drawSeatedPerson(ctx, commander, 'front', c.personX, c.personY, scale, tick)
  }
  drawSprite(ctx, 'execDesk', c.deskX, c.deskY, scale, theme)

  // Stepped pixel-art warm golden lamp pool radiating from brass shade onto desktop
  const lx = c.lampX - 8
  const ly = c.deskY
  if (theme === 'dark') {
    ctx.fillStyle = 'rgba(255, 224, 130, 0.14)'
    ctx.fillRect((lx - 6) * scale, (ly - 5) * scale, 26 * scale, 14 * scale)
    ctx.fillStyle = 'rgba(255, 232, 152, 0.22)'
    ctx.fillRect((lx - 2) * scale, (ly - 2) * scale, 20 * scale, 10 * scale)
    ctx.fillStyle = 'rgba(255, 244, 196, 0.26)'
    ctx.fillRect((lx + 1) * scale, (ly + 1) * scale, 14 * scale, 5 * scale)
  } else {
    ctx.fillStyle = 'rgba(255, 244, 196, 0.18)'
    ctx.fillRect(lx * scale, (ly + 1) * scale, 18 * scale, 7 * scale)
  }

  const screenOn = commander === null || commander.status !== 'offline'
  drawSprite(
    ctx,
    screenOn ? 'execMonitorLeftOn' : 'execMonitorLeftOff',
    c.monitorLeftX,
    c.monitorLeftY,
    scale,
    theme
  )
  drawSprite(
    ctx,
    screenOn ? 'execMonitorRightOn' : 'execMonitorRightOff',
    c.monitorRightX,
    c.monitorRightY,
    scale,
    theme
  )
  drawSprite(ctx, 'foldersPurple', c.foldersX, c.foldersY, scale, theme)
  drawSprite(ctx, 'execMug', c.mugX, c.mugY, scale, theme)
  drawSprite(ctx, 'keyboard', c.keyboardX, c.keyboardY, scale, theme)
  drawSprite(ctx, 'penCup', c.penCupX, c.penCupY, scale, theme)
  drawSprite(ctx, 'brassLamp', c.lampX, c.lampY, scale, theme)

  if (commander) {
    drawStatusBubble(ctx, commander.status, c.personX + 24, c.personY - 12, scale, tick)
  }
  drawWhiteboardNotes(ctx, scene.board, scale)
}
