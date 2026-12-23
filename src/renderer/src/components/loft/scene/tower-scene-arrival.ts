// Zero-stretch upright walking arrival painter (elevator opening + aisle stride).
import { pixelPeople } from '../../../lib/pixel-people/pixel-people'
import { COMMANDER_DRAW } from './tower-scene-commander'
import type { FloorScene, ScenePerson } from './tower-scene-contract'
import { REGULAR_DRAW } from './tower-scene-dynamic'
import { sceneColor, type SceneTheme } from './tower-scene-palette'
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'

export const ARRIVAL_TICKS = 12

export type WalkingOverlay = {
  readonly person: ScenePerson
  readonly x: number
  readonly y: number
  readonly step: number
  readonly doorOpen: number
}

export function drawElevatorDoorOpen(
  ctx: CanvasRenderingContext2D,
  openAmount: number,
  scale: number,
  theme: SceneTheme
): void {
  if (openAmount <= 0) {
    return
  }
  const half = Math.min(8, Math.round(openAmount * 8))
  ctx.fillStyle = theme === 'dark' ? '#4C3626' : '#6A4C36'
  ctx.fillRect((360 - half) * scale, 28 * scale, half * 2 * scale, 54 * scale)
  ctx.fillStyle = theme === 'dark' ? 'rgba(255, 224, 144, 0.45)' : 'rgba(255, 240, 190, 0.55)'
  ctx.fillRect((360 - half + 1) * scale, 30 * scale, Math.max(0, half * 2 - 2) * scale, 50 * scale)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect((360 - half - 1) * scale, 28 * scale, scale, 54 * scale)
  ctx.fillRect((360 + half) * scale, 28 * scale, scale, 54 * scale)
}

export function drawWalkingPerson(
  ctx: CanvasRenderingContext2D,
  person: ScenePerson,
  x: number,
  y: number,
  step: number,
  scale: number
): void {
  const bobY = step % 2 === 0 ? 0 : -1
  const stride = step % 2 === 0 ? 0 : 1
  const drawY = y + bobY

  ctx.fillStyle = 'rgba(56, 34, 24, 0.26)'
  ctx.fillRect((x + 10) * scale, (y + 38) * scale, 10 * scale, 2 * scale)

  ctx.save()
  ctx.beginPath()
  ctx.rect(x * scale, drawY * scale, 28 * scale, 29 * scale)
  ctx.clip()
  pixelPeople.drawSeated(ctx, person.person, 'stopped', 0, 'left', x * scale, drawY * scale, scale)
  ctx.restore()

  const backLegX = x + (stride === 0 ? 15 : 13)
  const frontLegX = x + (stride === 0 ? 11 : 16)
  const drawLeg = (lx: number, pantsCol: string): void => {
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect((lx - 1) * scale, (drawY + 29) * scale, 6 * scale, 10 * scale)
    ctx.fillStyle = sceneColor(pantsCol)
    ctx.fillRect(lx * scale, (drawY + 29) * scale, 4 * scale, 7 * scale)
    ctx.fillStyle = sceneColor('sh1')
    ctx.fillRect((lx - 1) * scale, (drawY + 36) * scale, 5 * scale, 2 * scale)
    ctx.fillStyle = sceneColor('sh2')
    ctx.fillRect((lx - 1) * scale, (drawY + 37) * scale, 5 * scale, scale)
  }
  drawLeg(backLegX, 'p3')
  drawLeg(frontLegX, 'p2')
}

export function computeArrivalOverlay(
  scene: FloorScene,
  seat: TowerSeatIndex | 'commander',
  step: number
): { walking: WalkingOverlay | null; highlight: boolean; hideSeat: boolean } {
  const info =
    scene.kind === 'commander'
      ? seat === 'commander' && scene.commander
        ? {
            person: scene.commander,
            targetX: COMMANDER_DRAW.personX,
            targetY: COMMANDER_DRAW.personY
          }
        : null
      : seat !== 'commander' && scene.seats[seat] && REGULAR_DRAW[seat]
        ? {
            person: scene.seats[seat]!,
            targetX: REGULAR_DRAW[seat].personX,
            targetY: REGULAR_DRAW[seat].personY
          }
        : null

  if (!info || step >= ARRIVAL_TICKS) {
    return { walking: null, highlight: false, hideSeat: false }
  }
  if (step >= 10) {
    return { walking: null, highlight: true, hideSeat: false }
  }
  const startX = 342
  const aisleY = scene.kind === 'commander' ? 54 : 68
  const wx = Math.round(startX + (info.targetX - startX) * (step / 9))
  const wy =
    step < 2
      ? Math.round(52 + (aisleY - 52) * (step / 2))
      : step <= 7
        ? aisleY
        : Math.round(aisleY + (info.targetY - aisleY) * ((step - 7) / 2))
  const doorOpen = step < 3 ? 1 : step < 5 ? 0.5 : 0
  return {
    walking: { person: info.person, x: wx, y: wy, step, doorOpen },
    highlight: false,
    hideSeat: true
  }
}
