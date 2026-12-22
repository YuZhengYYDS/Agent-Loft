// Static interior room backdrop painters for regular (4+ deterministic variants) and commander floors.
import { createPixelCanvas } from '../../../lib/pixel-people/pixel-sprite-decode'
import { TOWER_FLOOR_HEIGHT, TOWER_FLOOR_WIDTH } from './tower-scene-contract'
import {
  drawGroundedShadow,
  drawOuterCutawayFrame,
  drawSpriteAt,
  sceneColor,
  type SceneTheme
} from './tower-scene-palette'
import {
  drawCommanderStairwell,
  drawRegularStairwell,
  resolveRegularVariant
} from './tower-scene-variants'
import { drawPanoramicWindow } from './tower-scene-window'

export { buildGroundBackdrop, buildRoofBackdrop } from './tower-scene-window'
export { getSceneSprite } from './tower-scene-palette'
export { resolveRegularVariant } from './tower-scene-variants'

function drawLeftPerspectiveWall(
  ctx: CanvasRenderingContext2D,
  floorY: number,
  isCommander: boolean,
  theme: SceneTheme
): void {
  for (let x = 8; x < 42; x++) {
    const t = (x - 8) / 34
    const wallBottom = Math.round(138 - t * (138 - floorY))
    ctx.fillStyle = x < 22 ? sceneColor('wl4') : sceneColor('wl3')
    ctx.fillRect(x, 8, 1, wallBottom - 11)
    ctx.fillStyle = sceneColor('wl5')
    ctx.fillRect(x, 8, 1, 3)
    ctx.fillStyle = isCommander ? sceneColor('wn2') : sceneColor('dk3')
    ctx.fillRect(x, wallBottom - 3, 1, 3)
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(x, wallBottom, 1, 1)
    if (theme === 'dark') {
      ctx.fillStyle = 'rgba(26, 20, 44, 0.24)'
      ctx.fillRect(x, 8, 1, wallBottom - 8)
    }
  }
  ctx.fillStyle = sceneColor('wl5')
  ctx.fillRect(41, 8, 1, floorY - 10)
}

function drawCreamWallsAndFloor(
  ctx: CanvasRenderingContext2D,
  floorY: number,
  isCommander: boolean,
  winLeft: number,
  theme: SceneTheme
): void {
  const innerW = TOWER_FLOOR_WIDTH - 16
  ctx.fillStyle = sceneColor('wl2')
  ctx.fillRect(8, 8, innerW, floorY - 8)
  ctx.fillStyle = sceneColor('wl3')
  ctx.fillRect(8, 8, innerW, 5)
  ctx.fillStyle = sceneColor('wl4')
  ctx.fillRect(8, 8, innerW, 2)
  ctx.fillStyle = sceneColor('wl3')
  ctx.fillRect(8, floorY - 7, innerW, 5)

  ctx.fillStyle = isCommander ? sceneColor('wn2') : sceneColor('dk3')
  ctx.fillRect(8, floorY - 3, innerW, 3)
  ctx.fillStyle = isCommander ? sceneColor('wn1') : sceneColor('dk2')
  ctx.fillRect(8, floorY - 3, innerW, 1)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(8, floorY, innerW, 1)

  const plankLit = isCommander ? sceneColor('f2b') : sceneColor('f1b')
  const plankMid = isCommander ? sceneColor('f2c') : sceneColor('f1c')
  const plankDk = isCommander ? sceneColor('f2d') : sceneColor('f1d')
  const plankSeam = isCommander ? sceneColor('f2s') : sceneColor('f1s')

  const plankH = 6
  for (let py = floorY + 1, row = 0; py < 153; py += plankH, row++) {
    const h = Math.min(plankH, 153 - py)
    ctx.fillStyle = row % 2 === 0 ? plankLit : plankMid
    ctx.fillRect(8, py, innerW, h)
    ctx.fillStyle = plankSeam
    ctx.fillRect(8, py + h - 1, innerW, 1)
    const offset = (row * 19) % 38
    for (let jx = 18 + offset; jx < 372; jx += 38) {
      ctx.fillStyle = plankSeam
      ctx.fillRect(jx, py, 1, h)
      ctx.fillStyle = plankDk
      ctx.fillRect(jx + 1, py, 1, h - 1)
    }
  }

  if (theme === 'light') {
    const beams = isCommander
      ? [
          [winLeft + 4, winLeft + 34],
          [winLeft + 42, winLeft + 74],
          [winLeft + 84, winLeft + 118],
          [winLeft + 124, winLeft + 150]
        ]
      : [
          [winLeft + 2, winLeft + 30],
          [winLeft + 38, winLeft + 70],
          [winLeft + 78, winLeft + 108],
          [winLeft + 116, winLeft + 144]
        ]
    for (const [b0, b1] of beams) {
      for (let y = floorY + 1; y < 152; y++) {
        const shift = Math.floor((y - floorY) * 0.52)
        const sx = Math.max(12, b0 + shift)
        const ex = Math.min(372, b1 + shift)
        if (ex > sx) {
          ctx.fillStyle = 'rgba(255, 243, 204, 0.28)'
          ctx.fillRect(sx, y, ex - sx, 1)
          ctx.fillStyle = 'rgba(255, 248, 222, 0.14)'
          ctx.fillRect(Math.max(10, sx - 2), y, 2, 1)
          ctx.fillRect(ex, y, Math.min(2, 374 - ex), 1)
        }
      }
    }
  } else {
    ctx.fillStyle = 'rgba(24, 18, 44, 0.25)'
    ctx.fillRect(8, 8, innerW, floorY - 8)
    ctx.fillStyle = 'rgba(18, 14, 34, 0.12)'
    ctx.fillRect(8, 8, innerW, 14)
    ctx.fillStyle = 'rgba(22, 16, 38, 0.23)'
    ctx.fillRect(8, floorY + 1, innerW, 152 - floorY)
    ctx.fillStyle = 'rgba(255, 224, 156, 0.06)'
    ctx.fillRect(64, 24, 256, floorY - 26)
    ctx.fillStyle = 'rgba(255, 220, 148, 0.05)'
    ctx.fillRect(72, floorY + 6, 240, 128 - floorY)
  }

  drawLeftPerspectiveWall(ctx, floorY, isCommander, theme)
}

export function buildRegularFloorBackdrop(
  floor: number,
  theme: SceneTheme,
  shellOnly = false
): HTMLCanvasElement {
  const canvas = createPixelCanvas(TOWER_FLOOR_WIDTH, TOWER_FLOOR_HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }
  ctx.imageSmoothingEnabled = false

  drawCreamWallsAndFloor(ctx, 68, false, 46, theme)
  drawPanoramicWindow(ctx, 46, 16, 150, 44, 4, floor, theme)
  drawRegularStairwell(ctx, theme)
  drawSpriteAt(ctx, 'elevatorDoor', 346, 18, theme)

  if (!shellOnly) {
    const variant = resolveRegularVariant(floor)
    drawSpriteAt(ctx, variant.painting, 12, 22, theme)
    drawSpriteAt(ctx, variant.kanban, 202, 20, theme)
    drawSpriteAt(ctx, 'clock1f', 248, 18, theme)

    drawGroundedShadow(ctx, 276, 80, 52, 5)
    drawSpriteAt(ctx, variant.bookcase, 276, 14, theme)

    drawGroundedShadow(ctx, 16, 147, 52, 5)
    drawSpriteAt(ctx, variant.sofa, 16, 118, theme)

    if (variant.cornerProp === 'basket') {
      drawGroundedShadow(ctx, 290, 147, 42, 4)
      drawSpriteAt(ctx, 'blueprintBasket1f', 290, 124, theme)
    } else if (variant.cornerProp === 'lamp') {
      drawGroundedShadow(ctx, 300, 146, 20, 4)
      drawSpriteAt(ctx, 'floorLamp1f', 298, 102, theme)
    }
  }

  drawOuterCutawayFrame(ctx, theme)
  return canvas
}

export function buildCommanderFloorBackdrop(
  floor: number,
  theme: SceneTheme,
  shellOnly = false
): HTMLCanvasElement {
  const canvas = createPixelCanvas(TOWER_FLOOR_WIDTH, TOWER_FLOOR_HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }
  ctx.imageSmoothingEnabled = false

  drawCreamWallsAndFloor(ctx, 76, true, 84, theme)
  drawPanoramicWindow(ctx, 84, 14, 158, 60, 4, Math.max(4, floor), theme)
  drawSpriteAt(ctx, 'elevatorDoor', 346, 18, theme)

  if (!shellOnly) {
    drawSpriteAt(ctx, 'paintingSkew', 12, 22, theme)

    ctx.fillStyle = sceneColor('rg3')
    ctx.fillRect(42, 91, 60, 17)
    ctx.fillStyle = sceneColor('rg1')
    ctx.fillRect(44, 93, 56, 13)
    ctx.fillStyle = sceneColor('rg2')
    ctx.fillRect(46, 95, 52, 9)
    ctx.fillStyle = sceneColor('rg1')
    ctx.fillRect(48, 97, 48, 5)
    ctx.fillStyle = sceneColor('rg2')
    for (let fy = 92; fy <= 106; fy += 3) {
      ctx.fillRect(40, fy, 2, 1)
      ctx.fillRect(102, fy, 2, 1)
    }

    drawGroundedShadow(ctx, 18, 96, 46, 5)
    drawSpriteAt(ctx, 'sofa2f', 18, 63, theme)
    drawGroundedShadow(ctx, 64, 100, 30, 4)
    drawSpriteAt(ctx, 'coffeeTable2f', 61, 80, theme)

    drawGroundedShadow(ctx, 247, 90, 54, 5)
    drawSpriteAt(ctx, 'bookcase2f', 246, 16, theme)
    drawGroundedShadow(ctx, 299, 89, 16, 4)
    drawSpriteAt(ctx, 'filingCabinet2f', 298, 60, theme)

    drawSpriteAt(ctx, 'agentLoftPlaque', 304, 17, theme)
    drawGroundedShadow(ctx, 306, 106, 34, 4)
    drawSpriteAt(ctx, 'easelWhiteboard', 304, 50, theme)
  }

  drawCommanderStairwell(ctx, theme)
  drawOuterCutawayFrame(ctx, theme)
  return canvas
}
