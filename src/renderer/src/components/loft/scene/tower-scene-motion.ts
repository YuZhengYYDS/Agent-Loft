// Zero-stretch playConstruction() choreography and unified floor frame compositor.
import {
  paintCommanderAmbientBack,
  paintRegularAmbientBack,
  paintRegularAmbientFront
} from './tower-scene-ambient'
import {
  ARRIVAL_TICKS,
  computeArrivalOverlay,
  drawElevatorDoorOpen,
  drawWalkingPerson
} from './tower-scene-arrival'
import { resolveRegularVariant } from './tower-scene-backdrop'
import { paintCommanderDynamic } from './tower-scene-commander'
import { TOWER_FLOOR_HEIGHT, TOWER_FLOOR_WIDTH, type FloorScene } from './tower-scene-contract'
import { paintFloorCues, type ActiveCue } from './tower-scene-cues'
import { paintRegularDynamic, type DynamicPaintOptions } from './tower-scene-dynamic'
import { getSceneSprite, sceneColor, type SceneTheme } from './tower-scene-palette'
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'

export { ARRIVAL_TICKS }
export const CONSTRUCTION_TICKS = 16

export type MotionOverlay =
  | { readonly kind: 'construction'; readonly step: number }
  | { readonly kind: 'arrival'; readonly seat: TowerSeatIndex | 'commander'; readonly step: number }

export type BackdropLookup = (
  kind: 'regular' | 'commander',
  floor: number,
  theme: SceneTheme,
  pixelScale: number,
  shellOnly: boolean
) => HTMLCanvasElement

const SEAT_BUILD_ORDER = [0, 2, 1, 3, 4] as const

function drawSpriteScaled(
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

function drawRevealClipBorder(
  ctx: CanvasRenderingContext2D,
  clipY: number,
  clipH: number,
  scale: number
): void {
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(0, clipY, TOWER_FLOOR_WIDTH * scale, scale)
  ctx.fillRect(0, clipY + clipH - scale, TOWER_FLOOR_WIDTH * scale, scale)
  ctx.fillStyle = sceneColor('wf2')
  ctx.fillRect(scale, clipY + scale, (TOWER_FLOOR_WIDTH - 2) * scale, scale)
  ctx.fillRect(scale, clipY + clipH - 2 * scale, (TOWER_FLOOR_WIDTH - 2) * scale, scale)
}

function renderConstructionRegular(
  ctx: CanvasRenderingContext2D,
  scene: Extract<FloorScene, { kind: 'regular' }>,
  scale: number,
  theme: SceneTheme,
  tick: number,
  step: number,
  getBackdrop: BackdropLookup,
  dynOpts?: DynamicPaintOptions
): void {
  if (step < 4) {
    const shell = getBackdrop('regular', scene.floor, theme, scale, true)
    const progress = (step + 1) / 4
    const revealedH = Math.round(TOWER_FLOOR_HEIGHT * progress)
    const clipH = revealedH * scale
    const clipY = Math.round((TOWER_FLOOR_HEIGHT - revealedH) / 2) * scale
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, clipY, TOWER_FLOOR_WIDTH * scale, clipH)
    ctx.clip()
    ctx.drawImage(shell, 0, 0)
    paintRegularAmbientBack(ctx, scene.floor, scale, theme, tick, false)
    ctx.restore()
    drawRevealClipBorder(ctx, clipY, clipH, scale)
    return
  }

  if (step < 8) {
    const shell = getBackdrop('regular', scene.floor, theme, scale, true)
    ctx.drawImage(shell, 0, 0)
    paintRegularAmbientBack(ctx, scene.floor, scale, theme, tick, step >= 6)
    const variant = resolveRegularVariant(scene.floor)
    const drop = step === 4 ? -2 : step === 5 ? -1 : 0
    drawSpriteScaled(ctx, variant.painting, 12, 22 + drop, scale, theme)
    if (step >= 5) {
      drawSpriteScaled(ctx, variant.kanban, 202, 20 + (step === 5 ? -2 : 0), scale, theme)
      drawSpriteScaled(ctx, 'clock1f', 248, 18 + (step === 5 ? -2 : 0), scale, theme)
    }
    if (step >= 6) {
      drawSpriteScaled(ctx, variant.bookcase, 276, 14 + (step === 6 ? -2 : 0), scale, theme)
      drawSpriteScaled(ctx, variant.sofa, 16, 118 + (step === 6 ? -2 : 0), scale, theme)
    }
    if (step >= 7) {
      if (variant.cornerProp === 'basket') {
        drawSpriteScaled(ctx, 'blueprintBasket1f', 290, 124, scale, theme)
      } else if (variant.cornerProp === 'lamp') {
        drawSpriteScaled(ctx, 'floorLamp1f', 298, 102, scale, theme)
      }
      paintRegularAmbientFront(ctx, scene.floor, scale, theme, tick, false)
    }
    return
  }

  const full = getBackdrop('regular', scene.floor, theme, scale, false)
  ctx.drawImage(full, 0, 0)
  paintRegularAmbientBack(ctx, scene.floor, scale, theme, tick, true)

  const revealedCount = Math.min(SEAT_BUILD_ORDER.length, step - 7)
  const visibleSeats = [false, false, false, false, false]
  const seatDropY = [0, 0, 0, 0, 0]
  for (let i = 0; i < revealedCount; i++) {
    const idx = SEAT_BUILD_ORDER[i]
    visibleSeats[idx] = true
    if (i === revealedCount - 1 && step < 14) {
      seatDropY[idx] = -2
    }
  }
  paintRegularDynamic(ctx, scene, scale, theme, tick, { ...dynOpts, visibleSeats, seatDropY })
  paintRegularAmbientFront(ctx, scene.floor, scale, theme, tick, step >= 13)
}

function renderConstructionCommander(
  ctx: CanvasRenderingContext2D,
  scene: Extract<FloorScene, { kind: 'commander' }>,
  scale: number,
  theme: SceneTheme,
  tick: number,
  step: number,
  getBackdrop: BackdropLookup,
  dynOpts?: DynamicPaintOptions
): void {
  if (step < 4) {
    const shell = getBackdrop('commander', scene.floor, theme, scale, true)
    const progress = (step + 1) / 4
    const revealedH = Math.round(TOWER_FLOOR_HEIGHT * progress)
    const clipH = revealedH * scale
    const clipY = Math.round((TOWER_FLOOR_HEIGHT - revealedH) / 2) * scale
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, clipY, TOWER_FLOOR_WIDTH * scale, clipH)
    ctx.clip()
    ctx.drawImage(shell, 0, 0)
    paintCommanderAmbientBack(ctx, scene.floor, scale, theme, tick, false)
    ctx.restore()
    drawRevealClipBorder(ctx, clipY, clipH, scale)
    return
  }
  const full = getBackdrop('commander', scene.floor, theme, scale, false)
  ctx.drawImage(full, 0, 0)
  paintCommanderAmbientBack(ctx, scene.floor, scale, theme, tick, step >= 7)
  if (step >= 9) {
    const drop = step === 9 ? -3 : step === 10 ? -1 : 0
    paintCommanderDynamic(ctx, scene, scale, theme, tick, { ...dynOpts, commanderDropY: drop })
  }
}

export function renderFloorFrame(
  ctx: CanvasRenderingContext2D,
  scene: FloorScene,
  scale: number,
  theme: SceneTheme,
  tick: number,
  getBackdrop: BackdropLookup,
  dynOpts?: DynamicPaintOptions,
  motion?: MotionOverlay | null,
  cues?: readonly ActiveCue[]
): void {
  if (motion?.kind === 'construction' && motion.step < CONSTRUCTION_TICKS - 1) {
    if (scene.kind === 'regular') {
      renderConstructionRegular(ctx, scene, scale, theme, tick, motion.step, getBackdrop, dynOpts)
    } else {
      renderConstructionCommander(ctx, scene, scale, theme, tick, motion.step, getBackdrop, dynOpts)
    }
    return
  }

  const backdrop = getBackdrop(scene.kind, scene.floor, theme, scale, false)
  ctx.drawImage(backdrop, 0, 0)

  const arrival =
    motion?.kind === 'arrival' ? computeArrivalOverlay(scene, motion.seat, motion.step) : null
  const effectiveOpts: DynamicPaintOptions | undefined = arrival?.hideSeat
    ? { ...dynOpts, hiddenSeat: motion?.kind === 'arrival' ? motion.seat : undefined }
    : arrival?.highlight
      ? { ...dynOpts, highlightSeat: motion?.kind === 'arrival' ? motion.seat : undefined }
      : dynOpts

  if (scene.kind === 'regular') {
    paintRegularAmbientBack(ctx, scene.floor, scale, theme, tick, true)
    if (arrival?.walking && arrival.walking.doorOpen > 0) {
      drawElevatorDoorOpen(ctx, arrival.walking.doorOpen, scale, theme)
    }
    paintRegularDynamic(ctx, scene, scale, theme, tick, effectiveOpts)
    paintRegularAmbientFront(ctx, scene.floor, scale, theme, tick, true)
  } else {
    paintCommanderAmbientBack(ctx, scene.floor, scale, theme, tick, true)
    if (arrival?.walking && arrival.walking.doorOpen > 0) {
      drawElevatorDoorOpen(ctx, arrival.walking.doorOpen, scale, theme)
    }
    paintCommanderDynamic(ctx, scene, scale, theme, tick, effectiveOpts)
  }

  if (arrival?.walking) {
    drawWalkingPerson(
      ctx,
      arrival.walking.person,
      arrival.walking.x,
      arrival.walking.y,
      arrival.walking.step,
      scale
    )
  }

  paintFloorCues(ctx, scene, scale, theme, cues)
}
