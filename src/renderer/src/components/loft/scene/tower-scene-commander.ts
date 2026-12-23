// Commander floor dynamic painter: executive desk, dual monitors, brass lamp, commander & whiteboard notes.
import layoutsData from '../../../assets/pixel-tower/scene-layouts.json'
import { drawCoffeeSteam, drawMonitorAmbient } from './tower-scene-ambient'
import type { CommanderFloorScene } from './tower-scene-contract'
import {
  drawDeskShadow,
  drawSeatedPerson,
  drawSprite,
  drawStatusBubble,
  type DynamicPaintOptions
} from './tower-scene-dynamic'
import { drawSelectionGlow, type SceneTheme } from './tower-scene-palette'

export const COMMANDER_DRAW = layoutsData.commanderDraw
const BOARD_RECT = layoutsData.anchors.commanderBoard

function drawWhiteboardNotes(
  ctx: CanvasRenderingContext2D,
  board: CommanderFloorScene['board'],
  scale: number
): void {
  if (!board) {
    return
  }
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

  const bx = BOARD_RECT.x + 7
  const by = BOARD_RECT.y + 9
  const maxNotes = Math.min(9, notes.length)
  for (let i = 0; i < maxNotes; i++) {
    const nx = bx + (i % 3) * 8
    const ny = by + Math.floor(i / 3) * 9
    ctx.fillStyle = 'rgba(46, 32, 43, 0.22)'
    ctx.fillRect((nx + 1) * scale, (ny + 1) * scale, 6 * scale, 7 * scale)
    ctx.fillStyle = notes[i]
    ctx.fillRect(nx * scale, ny * scale, 6 * scale, 7 * scale)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.fillRect(nx * scale, ny * scale, 6 * scale, scale)
  }
}

export function paintCommanderDynamic(
  ctx: CanvasRenderingContext2D,
  scene: CommanderFloorScene,
  scale: number,
  theme: SceneTheme,
  tick: number,
  opts?: DynamicPaintOptions
): void {
  const c = COMMANDER_DRAW
  const dy = opts?.commanderDropY ?? 0
  const commander = opts?.hideAllPeople || opts?.hiddenSeat === 'commander' ? null : scene.commander

  if (commander?.selected || opts?.highlightSeat === 'commander') {
    drawSelectionGlow(ctx, c.deskX + 78, c.deskY + 51, 84, 10, scale, theme)
  }
  drawDeskShadow(ctx, c.deskX + 2, c.deskY + 52, 152, 6, scale)
  drawSprite(ctx, 'execChair', c.chairX, c.chairY + dy, scale, theme)

  if (commander) {
    drawSeatedPerson(ctx, commander, 'front', c.personX, c.personY + dy, scale, tick, opts)
  }
  drawSprite(ctx, 'execDesk', c.deskX, c.deskY + dy, scale, theme)

  const lx = c.lampX - 10
  const ly = c.deskY + dy
  if (theme === 'dark') {
    ctx.fillStyle = 'rgba(255, 220, 122, 0.14)'
    ctx.fillRect((lx - 14) * scale, (ly - 8) * scale, 48 * scale, 26 * scale)
    ctx.fillStyle = 'rgba(255, 232, 150, 0.22)'
    ctx.fillRect((lx - 5) * scale, (ly - 3) * scale, 30 * scale, 15 * scale)
    ctx.fillStyle = 'rgba(255, 246, 198, 0.28)'
    ctx.fillRect((lx + 1) * scale, (ly + 1) * scale, 18 * scale, 8 * scale)
  } else {
    ctx.fillStyle = 'rgba(255, 244, 196, 0.18)'
    ctx.fillRect(lx * scale, (ly + 1) * scale, 22 * scale, 9 * scale)
  }

  const screenOn = commander === null || commander.status !== 'offline'
  drawSprite(
    ctx,
    screenOn ? 'execMonitorLeftOn' : 'execMonitorLeftOff',
    c.monitorLeftX,
    c.monitorLeftY + dy,
    scale,
    theme
  )
  drawSprite(
    ctx,
    screenOn ? 'execMonitorRightOn' : 'execMonitorRightOff',
    c.monitorRightX,
    c.monitorRightY + dy,
    scale,
    theme
  )
  drawMonitorAmbient(
    ctx,
    c.monitorLeftX,
    c.monitorLeftY + dy,
    true,
    commander,
    scale,
    theme,
    tick,
    3
  )
  drawMonitorAmbient(
    ctx,
    c.monitorRightX,
    c.monitorRightY + dy,
    true,
    commander,
    scale,
    theme,
    tick,
    11
  )
  drawSprite(ctx, 'foldersPurple', c.foldersX, c.foldersY + dy, scale, theme)
  drawSprite(ctx, 'execMug', c.mugX, c.mugY + dy, scale, theme)
  if (dy === 0) {
    drawCoffeeSteam(ctx, c.mugX + 2, c.mugY, scale, tick, 2)
  }
  drawSprite(ctx, 'keyboard', c.keyboardX, c.keyboardY + dy, scale, theme)
  drawSprite(ctx, 'penCup', c.penCupX, c.penCupY + dy, scale, theme)
  drawSprite(ctx, 'brassLamp', c.lampX, c.lampY + dy, scale, theme)

  if (commander) {
    drawStatusBubble(ctx, commander, c.bubbleX, c.bubbleY + dy, scale, tick)
  }
  drawWhiteboardNotes(ctx, scene.board, scale)
}
