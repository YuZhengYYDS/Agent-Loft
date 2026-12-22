// Fixture-only architectural room painters. Production code must never import this file.
import type { PixelBubble, PixelPose } from '@/lib/pixel-people/pixel-people-contract'
import type { TowerStatus } from '../../../../../../shared/tower/tower-status-contract'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  type CommanderFloorScene,
  type RegularFloorScene,
  type ScenePerson
} from '../../scene/tower-scene-contract'
import { blueprintPeople } from './blueprint-people'
import type { RoomPalette } from './blueprint-styles'

export function fillArtRect(
  ctx: CanvasRenderingContext2D,
  s: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color
  ctx.fillRect(x * s, y * s, w * s, h * s)
}

function poseFor(status: TowerStatus): PixelPose {
  switch (status) {
    case 'running':
      return 'typing'
    case 'needs-input':
      return 'raise-hand'
    case 'thinking':
      return 'thinking'
    case 'waiting':
      return 'waiting'
    case 'reviewing':
      return 'reading'
    case 'completed':
      return 'cheer'
    case 'failed':
      return 'slump'
    case 'cancelled':
      return 'stopped'
    case 'offline':
      return 'away'
    default:
      return 'idle'
  }
}

function bubbleFor(status: TowerStatus): PixelBubble | null {
  switch (status) {
    case 'needs-input':
      return 'question'
    case 'failed':
      return 'alert'
    case 'completed':
      return 'check'
    case 'waiting':
      return 'hourglass'
    case 'thinking':
      return 'thought'
    default:
      return null
  }
}

function drawRoomShell(ctx: CanvasRenderingContext2D, s: number, p: RoomPalette): void {
  fillArtRect(ctx, s, 0, 0, TOWER_FLOOR_WIDTH, TOWER_FLOOR_HEIGHT, p.woodDark)
  fillArtRect(ctx, s, 2, 2, TOWER_FLOOR_WIDTH - 4, TOWER_FLOOR_HEIGHT - 4, p.woodMid)
  fillArtRect(ctx, s, 8, 6, TOWER_FLOOR_WIDTH - 16, 86, p.wall)
  fillArtRect(ctx, s, 8, 84, TOWER_FLOOR_WIDTH - 16, 8, p.wallShade)
  fillArtRect(ctx, s, 8, 92, TOWER_FLOOR_WIDTH - 16, 62, p.floorBase)
  for (let y = 98; y < 154; y += 8) {
    fillArtRect(ctx, s, 8, y, TOWER_FLOOR_WIDTH - 16, 1, p.floorPlank)
  }
  ctx.fillStyle = p.sunBeam
  ctx.beginPath()
  ctx.moveTo(86 * s, 92 * s)
  ctx.lineTo(254 * s, 92 * s)
  ctx.lineTo(298 * s, 154 * s)
  ctx.lineTo(130 * s, 154 * s)
  ctx.closePath()
  ctx.fill()
}

function drawCityWindow(
  ctx: CanvasRenderingContext2D,
  s: number,
  p: RoomPalette,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  fillArtRect(ctx, s, x - 2, y - 2, w + 4, h + 4, p.woodMid)
  fillArtRect(ctx, s, x, y, w, h, p.skyTop)
  fillArtRect(ctx, s, x, y + Math.floor(h * 0.55), w, Math.ceil(h * 0.45), p.skyBot)
  fillArtRect(ctx, s, x + 16, y + 8, 22, 5, 'rgba(255,255,255,0.75)')
  fillArtRect(ctx, s, x + w - 58, y + 10, 26, 5, 'rgba(255,255,255,0.7)')
  const towers = [14, 24, 18, 30, 16, 26, 20, 28, 15, 22]
  let bx = x + 6
  for (let i = 0; i < towers.length && bx < x + w - 12; i++) {
    const th = Math.min(h - 14, towers[i])
    fillArtRect(ctx, s, bx, y + h - th, 14, th, i % 2 === 0 ? p.cityFar : p.cityNear)
    bx += 18
  }
  fillArtRect(ctx, s, x + Math.floor(w / 3), y, 2, h, p.woodLight)
  fillArtRect(ctx, s, x + Math.floor((w * 2) / 3), y, 2, h, p.woodLight)
  fillArtRect(ctx, s, x, y + Math.floor(h / 2), w, 2, p.woodLight)
}

function drawPlant(
  ctx: CanvasRenderingContext2D,
  s: number,
  p: RoomPalette,
  x: number,
  y: number
): void {
  fillArtRect(ctx, s, x + 3, y + 14, 12, 10, '#C77A4A')
  fillArtRect(ctx, s, x + 2, y + 12, 14, 3, '#A85F34')
  fillArtRect(ctx, s, x + 4, y + 2, 10, 10, p.leaf)
  fillArtRect(ctx, s, x, y + 5, 6, 6, p.leafDark)
  fillArtRect(ctx, s, x + 12, y + 5, 6, 6, p.leafDark)
}

function drawBookshelf(
  ctx: CanvasRenderingContext2D,
  s: number,
  p: RoomPalette,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  fillArtRect(ctx, s, x, y, w, h, p.woodDark)
  fillArtRect(ctx, s, x + 2, y + 2, w - 4, h - 4, p.woodMid)
  const colors = ['#D95F5F', '#4F8CC9', '#E6B84C', '#5CA86E', '#8C66B8']
  for (let sy = y + 6; sy < y + h - 8; sy += 12) {
    fillArtRect(ctx, s, x + 3, sy + 8, w - 6, 2, p.woodDark)
    for (let bx = x + 4, idx = 0; bx < x + w - 7; bx += 5, idx++) {
      fillArtRect(ctx, s, bx, sy + 1, 4, 7, colors[(idx + sy) % colors.length])
    }
  }
}

function drawDeskUnit(
  ctx: CanvasRenderingContext2D,
  s: number,
  p: RoomPalette,
  cx: number,
  baselineY: number,
  facing: 'left' | 'right',
  person: ScenePerson | null,
  frame: number
): void {
  const deskX = cx - 28
  const deskY = baselineY - 22
  if (person?.selected) {
    fillArtRect(ctx, s, deskX - 18, deskY - 24, 92, 46, 'rgba(116, 85, 184, 0.22)')
  }
  const personX = facing === 'right' ? deskX - 16 : deskX + 44
  fillArtRect(ctx, s, personX + 4, deskY - 4, 16, 20, '#4E566E')
  if (person) {
    blueprintPeople.drawSeated(
      ctx,
      person.person,
      poseFor(person.status),
      frame,
      facing,
      personX * s,
      (deskY - 22) * s,
      s
    )
    const bubble = bubbleFor(person.status)
    if (bubble) {
      const bx = facing === 'left' ? personX - 13 : personX + 14
      blueprintPeople.drawBubble(ctx, bubble, 0, bx * s, (deskY - 27) * s, s)
    }
  }
  fillArtRect(ctx, s, deskX, deskY, 56, 6, p.deskTop)
  fillArtRect(ctx, s, deskX + 2, deskY + 6, 52, 16, p.desk)
  fillArtRect(ctx, s, deskX + 4, deskY + 22, 4, 4, p.woodDark)
  fillArtRect(ctx, s, deskX + 48, deskY + 22, 4, 4, p.woodDark)
  const monX = facing === 'right' ? deskX + 26 : deskX + 8
  fillArtRect(ctx, s, monX, deskY - 16, 22, 14, p.outline)
  fillArtRect(ctx, s, monX + 2, deskY - 14, 18, 10, p.screen)
  if (person && person.status !== 'offline') {
    fillArtRect(ctx, s, monX + 4, deskY - 12, 10, 2, '#6CE0A0')
    fillArtRect(ctx, s, monX + 4, deskY - 8, 13, 2, '#86B8F5')
  }
  fillArtRect(ctx, s, monX + 9, deskY - 2, 4, 2, p.outline)
}

export function drawCommanderFloor(
  ctx: CanvasRenderingContext2D,
  scene: CommanderFloorScene,
  s: number,
  p: RoomPalette,
  frame: number
): void {
  drawRoomShell(ctx, s, p)
  drawCityWindow(ctx, s, p, 92, 18, 174, 62)
  fillArtRect(ctx, s, 18, 28, 22, 18, p.woodMid)
  fillArtRect(ctx, s, 20, 30, 18, 14, '#E8A568')
  drawPlant(ctx, s, p, 56, 36)
  fillArtRect(ctx, s, 22, 66, 44, 24, p.sofa)
  fillArtRect(ctx, s, 24, 78, 40, 10, p.sofaShade)
  for (let i = 0; i < 6; i++) {
    fillArtRect(ctx, s, 10 + i * 6, 104 + i * 8, 22, 6, p.woodLight)
  }
  const boardFace = p.wall === '#2C283A' ? '#CFCBE0' : '#F8F7FC'
  drawBookshelf(ctx, s, p, 274, 34, 42, 66)
  fillArtRect(ctx, s, 322, 60, 38, 48, p.woodMid)
  fillArtRect(ctx, s, 325, 63, 32, 42, boardFace)
  if (scene.board) {
    fillArtRect(ctx, s, 328, 68, 10, 8, '#F6D365')
    fillArtRect(ctx, s, 342, 68, 10, 8, '#F39FA8')
    fillArtRect(ctx, s, 328, 82, 10, 8, '#7DC4E8')
    fillArtRect(ctx, s, 342, 82, 10, 8, '#93D69A')
  }
  if (scene.commander?.selected) {
    fillArtRect(ctx, s, 128, 88, 152, 46, 'rgba(116, 85, 184, 0.22)')
  }
  fillArtRect(ctx, s, 186, 60, 36, 36, '#5A3A3A')
  if (scene.commander) {
    blueprintPeople.drawSeated(
      ctx,
      scene.commander.person,
      poseFor(scene.commander.status),
      frame,
      'front',
      192 * s,
      58 * s,
      s
    )
  }
  fillArtRect(ctx, s, 130, 92, 148, 8, '#9B653E')
  fillArtRect(ctx, s, 134, 100, 140, 30, '#784A2C')
  fillArtRect(ctx, s, 144, 72, 28, 18, p.outline)
  fillArtRect(ctx, s, 146, 74, 24, 14, p.screen)
  fillArtRect(ctx, s, 234, 72, 28, 18, p.outline)
  fillArtRect(ctx, s, 236, 74, 24, 14, p.screen)
  fillArtRect(ctx, s, 150, 78, 14, 2, '#6CE0A0')
  fillArtRect(ctx, s, 240, 78, 14, 2, '#86B8F5')
}

export function drawRegularFloor(
  ctx: CanvasRenderingContext2D,
  scene: RegularFloorScene,
  s: number,
  p: RoomPalette,
  frame: number
): void {
  drawRoomShell(ctx, s, p)
  drawCityWindow(ctx, s, p, 52, 18, 178, 34)
  // Deterministic per-floor decor accent so higher floors feel distinct yet cohesive.
  const wallArtColors = ['#E8A568', '#7BB3D9', '#8CC48B']
  const sofaColors = [p.sofa, '#5E7FA6', '#7A689E']
  const floorVariant = (scene.floor - 1) % 3
  fillArtRect(ctx, s, 18, 28, 22, 18, p.woodMid)
  fillArtRect(ctx, s, 20, 30, 18, 14, wallArtColors[floorVariant])
  const paperFace = p.wall === '#2C283A' ? '#CFCBE0' : '#F7F5FC'
  fillArtRect(ctx, s, 244, 20, 38, 22, paperFace)
  fillArtRect(ctx, s, 248, 24, 12, 6, '#F5C451')
  fillArtRect(ctx, s, 264, 24, 12, 6, '#7FC2E6')
  fillArtRect(ctx, s, 294, 20, 16, 16, paperFace)
  fillArtRect(ctx, s, 301, 24, 2, 5, p.outline)
  drawBookshelf(ctx, s, p, 318, 32, 46, 62)
  drawPlant(ctx, s, p, 16, 68)
  fillArtRect(ctx, s, 16, 118, 48, 28, sofaColors[floorVariant])
  fillArtRect(ctx, s, 18, 130, 44, 12, p.sofaShade)
  drawPlant(ctx, s, p, 340, 114)
  if (scene.floor === 1) {
    fillArtRect(ctx, s, 294, 138, 28, 10, '#E3D5C5')
    fillArtRect(ctx, s, 298, 134, 20, 10, '#E5953E')
    fillArtRect(ctx, s, 300, 132, 4, 3, '#E5953E')
    fillArtRect(ctx, s, 306, 132, 4, 3, '#E5953E')
  }
  drawDeskUnit(ctx, s, p, 96, 84, 'right', scene.seats[0] ?? null, frame)
  drawDeskUnit(ctx, s, p, 200, 84, 'right', scene.seats[1] ?? null, frame)
  drawDeskUnit(ctx, s, p, 298, 84, 'left', scene.seats[2] ?? null, frame)
  drawDeskUnit(ctx, s, p, 142, 138, 'right', scene.seats[3] ?? null, frame)
  drawDeskUnit(ctx, s, p, 252, 138, 'left', scene.seats[4] ?? null, frame)
}
