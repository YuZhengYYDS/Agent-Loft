// Static interior room backdrop painters for 256x112 regular (1F+) and commander floors.
import { createPixelCanvas } from '../../../lib/pixel-people/pixel-sprite-decode'
import { TOWER_FLOOR_HEIGHT, TOWER_FLOOR_WIDTH } from './tower-scene-contract'
import {
  drawGroundedShadow,
  drawOuterCutawayFrame,
  drawSpriteAt,
  sceneColor,
  type SceneTheme
} from './tower-scene-palette'
import { drawPanoramicWindow } from './tower-scene-window'

export { buildGroundBackdrop, buildRoofBackdrop } from './tower-scene-window'
export { getSceneSprite } from './tower-scene-palette'

function drawLeftPerspectiveWall(
  ctx: CanvasRenderingContext2D,
  floorY: number,
  isCommander: boolean
): void {
  for (let x = 5; x < 26; x++) {
    const t = (x - 5) / 21
    const wallBottom = Math.round(98 - t * (98 - floorY))
    ctx.fillStyle = x < 14 ? sceneColor('wl4') : sceneColor('wl3')
    ctx.fillRect(x, 5, 1, wallBottom - 8)
    ctx.fillStyle = sceneColor('wl5')
    ctx.fillRect(x, 5, 1, 2)
    ctx.fillStyle = isCommander ? sceneColor('wn2') : sceneColor('dk3')
    ctx.fillRect(x, wallBottom - 3, 1, 3)
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(x, wallBottom, 1, 1)
  }
  ctx.fillStyle = sceneColor('wl5')
  ctx.fillRect(25, 5, 1, floorY - 7)
}

function drawCreamWallsAndFloor(
  ctx: CanvasRenderingContext2D,
  floorY: number,
  isCommander: boolean,
  winLeft: number,
  theme: SceneTheme
): void {
  const innerW = TOWER_FLOOR_WIDTH - 10
  ctx.fillStyle = sceneColor('wl2')
  ctx.fillRect(5, 5, innerW, floorY - 5)
  ctx.fillStyle = sceneColor('wl3')
  ctx.fillRect(5, 5, innerW, 4)
  ctx.fillStyle = sceneColor('wl4')
  ctx.fillRect(5, 5, innerW, 2)
  ctx.fillStyle = sceneColor('wl3')
  ctx.fillRect(5, floorY - 5, innerW, 3)

  ctx.fillStyle = isCommander ? sceneColor('wn2') : sceneColor('dk3')
  ctx.fillRect(5, floorY - 2, innerW, 2)
  ctx.fillStyle = isCommander ? sceneColor('wn1') : sceneColor('dk2')
  ctx.fillRect(5, floorY - 2, innerW, 1)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(5, floorY, innerW, 1)

  const plankLit = isCommander ? sceneColor('f2b') : sceneColor('f1b')
  const plankMid = isCommander ? sceneColor('f2c') : sceneColor('f1c')
  const plankDk = isCommander ? sceneColor('f2d') : sceneColor('f1d')
  const plankSeam = isCommander ? sceneColor('f2s') : sceneColor('f1s')

  const plankH = 5
  for (let py = floorY + 1, row = 0; py < 107; py += plankH, row++) {
    const h = Math.min(plankH, 107 - py)
    ctx.fillStyle = row % 2 === 0 ? plankLit : plankMid
    ctx.fillRect(5, py, innerW, h)
    ctx.fillStyle = plankSeam
    ctx.fillRect(5, py + h - 1, innerW, 1)
    const offset = (row * 13) % 28
    for (let jx = 12 + offset; jx < 248; jx += 28) {
      ctx.fillStyle = plankSeam
      ctx.fillRect(jx, py, 1, h)
      ctx.fillStyle = plankDk
      ctx.fillRect(jx + 1, py, 1, h - 1)
    }
  }

  if (theme === 'light') {
    const beams = isCommander
      ? [
          [winLeft + 2, winLeft + 24],
          [winLeft + 28, winLeft + 52],
          [winLeft + 56, winLeft + 80],
          [winLeft + 84, winLeft + 102]
        ]
      : [
          [winLeft + 2, winLeft + 22],
          [winLeft + 26, winLeft + 48],
          [winLeft + 54, winLeft + 76],
          [winLeft + 80, winLeft + 102]
        ]
    for (const [b0, b1] of beams) {
      for (let y = floorY + 1; y < 107; y++) {
        const shift = Math.floor((y - floorY) * 0.52)
        const sx = Math.max(8, b0 + shift)
        const ex = Math.min(249, b1 + shift)
        if (ex > sx) {
          ctx.fillStyle = 'rgba(255, 243, 204, 0.28)'
          ctx.fillRect(sx, y, ex - sx, 1)
          ctx.fillStyle = 'rgba(255, 248, 222, 0.14)'
          ctx.fillRect(Math.max(6, sx - 1), y, 1, 1)
          ctx.fillRect(ex, y, Math.min(1, 250 - ex), 1)
        }
      }
    }
  } else {
    ctx.fillStyle = 'rgba(24, 20, 42, 0.16)'
    ctx.fillRect(5, 5, innerW, floorY - 5)
    ctx.fillStyle = 'rgba(20, 16, 34, 0.14)'
    ctx.fillRect(5, floorY + 1, innerW, 106 - floorY)
  }

  drawLeftPerspectiveWall(ctx, floorY, isCommander)
}

function drawCommanderStairwell(ctx: CanvasRenderingContext2D, theme: SceneTheme): void {
  // Foreground descending wooden staircase & cozy lantern alcove on far-left (x=5..36, y=66..106)
  ctx.fillStyle = sceneColor('wn4')
  ctx.fillRect(5, 88, 16, 19)
  ctx.fillStyle = theme === 'dark' ? 'rgba(255, 232, 156, 0.44)' : 'rgba(255, 232, 156, 0.32)'
  ctx.fillRect(6, 90, 13, 16)
  ctx.fillStyle = sceneColor('brs2')
  ctx.fillRect(8, 95, 6, 7)
  ctx.fillStyle = sceneColor('glow')
  ctx.fillRect(9, 96, 4, 5)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(8, 94, 6, 1)
  ctx.fillRect(8, 102, 6, 1)

  for (let step = 0; step < 6; step++) {
    const sx = 5 + step * 4
    const sy = 77 + step * 5
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(sx, sy - 1, 14, 6)
    ctx.fillStyle = sceneColor('dk1')
    ctx.fillRect(sx, sy, 13, 2)
    ctx.fillStyle = sceneColor('dk2')
    ctx.fillRect(sx, sy + 2, 13, 1)
    ctx.fillStyle = sceneColor('dk4')
    ctx.fillRect(sx, sy + 3, 13, 2)
  }
  for (let post = 0; post < 6; post++) {
    const px = 7 + post * 5
    const py = 65 + post * 5
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(px - 1, py, 3, 13)
    ctx.fillStyle = sceneColor('dk2')
    ctx.fillRect(px, py, 1, 12)
  }
  for (let i = 0; i < 31; i++) {
    const rx = 5 + i
    const ry = 63 + Math.floor(i * 0.94)
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(rx, ry - 1, 2, 4)
    ctx.fillStyle = sceneColor('dk1')
    ctx.fillRect(rx, ry, 2, 1)
    ctx.fillStyle = sceneColor('dk3')
    ctx.fillRect(rx, ry + 1, 2, 1)
  }
}

function drawRegularStairwell(ctx: CanvasRenderingContext2D, theme: SceneTheme): void {
  // Compact recessed wooden stairwell doorway aligned directly under 2F stairs (x=5..22, y=42..78)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(5, 42, 17, 37)
  ctx.fillStyle = sceneColor('dk3')
  ctx.fillRect(5, 43, 16, 35)
  ctx.fillStyle = sceneColor('dk1')
  ctx.fillRect(5, 43, 15, 1)
  ctx.fillStyle = sceneColor('wn5')
  ctx.fillRect(6, 45, 12, 32)
  ctx.fillStyle = theme === 'dark' ? 'rgba(255, 226, 148, 0.42)' : 'rgba(255, 226, 148, 0.28)'
  ctx.fillRect(7, 45, 10, 12)
  ctx.fillStyle = sceneColor('glow')
  ctx.fillRect(10, 47, 3, 3)

  for (let s = 0; s < 5; s++) {
    const sy = 72 - s * 5
    const sw = 12 - s
    ctx.fillStyle = sceneColor('dk1')
    ctx.fillRect(6, sy, sw, 1)
    ctx.fillStyle = sceneColor('dk2')
    ctx.fillRect(6, sy + 1, sw, 2)
    ctx.fillStyle = sceneColor('dk4')
    ctx.fillRect(6, sy + 3, sw, 1)
  }
  ctx.fillStyle = sceneColor('dk2')
  ctx.fillRect(19, 43, 2, 35)
  ctx.fillStyle = sceneColor('dk1')
  ctx.fillRect(19, 43, 1, 35)
}

export function buildRegularFloorBackdrop(floor: number, theme: SceneTheme): HTMLCanvasElement {
  const canvas = createPixelCanvas(TOWER_FLOOR_WIDTH, TOWER_FLOOR_HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }
  ctx.imageSmoothingEnabled = false

  drawCreamWallsAndFloor(ctx, 46, false, 28, theme)
  drawPanoramicWindow(ctx, 28, 10, 106, 30, 4, floor, theme)
  drawRegularStairwell(ctx, theme)

  drawSpriteAt(ctx, 'paintingSkew', 6, 15, theme)
  drawGroundedShadow(ctx, 122, 39, 8, 2)
  drawSpriteAt(ctx, 'sillPlant', 119, 24, theme)
  drawSpriteAt(ctx, 'kanban1f', 137, 12, theme)
  drawSpriteAt(ctx, 'clock1f', 167, 10, theme)

  drawGroundedShadow(ctx, 183, 55, 36, 4)
  drawSpriteAt(ctx, 'bookcase1f', 183, 9, theme)
  drawSpriteAt(ctx, 'elevatorDoor', 229, 12, theme)

  // Left cozy plant beside stairwell + edge-cropped dusty-teal loveseat
  drawGroundedShadow(ctx, 13, 81, 16, 3)
  drawSpriteAt(ctx, 'plantSmall1f', 11, 57, theme)
  drawGroundedShadow(ctx, 7, 104, 36, 3)
  drawSpriteAt(ctx, 'sofa1f', 7, 82, theme)

  // Sleeping orange tabby cat on oval braided rug (1F only!)
  if (floor === 1) {
    drawGroundedShadow(ctx, 200, 103, 33, 3)
    drawSpriteAt(ctx, 'catRug1f', 199, 86, theme)
  }

  // Bottom-right lush leafy plant kissing right outer cutaway beam
  drawGroundedShadow(ctx, 227, 103, 23, 3)
  drawSpriteAt(ctx, 'plantLarge1f', 226, 68, theme)
  drawOuterCutawayFrame(ctx, theme)
  return canvas
}

export function buildCommanderFloorBackdrop(floor: number, theme: SceneTheme): HTMLCanvasElement {
  const canvas = createPixelCanvas(TOWER_FLOOR_WIDTH, TOWER_FLOOR_HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }
  ctx.imageSmoothingEnabled = false

  drawCreamWallsAndFloor(ctx, 52, true, 56, theme)
  drawPanoramicWindow(ctx, 56, 9, 106, 41, 4, floor + 2, theme)

  drawSpriteAt(ctx, 'paintingSkew', 6, 13, theme)
  drawGroundedShadow(ctx, 32, 52, 22, 4)
  drawSpriteAt(ctx, 'monstera2f', 29, 12, theme)

  // Cream woven lounge rug with fringe tassels clear of staircase railing
  ctx.fillStyle = sceneColor('rg3')
  ctx.fillRect(26, 64, 42, 12)
  ctx.fillStyle = sceneColor('rg1')
  ctx.fillRect(28, 65, 38, 10)
  ctx.fillStyle = sceneColor('rg2')
  ctx.fillRect(30, 67, 34, 6)
  ctx.fillStyle = sceneColor('rg1')
  ctx.fillRect(32, 68, 30, 4)
  ctx.fillStyle = sceneColor('rg2')
  for (let fy = 65; fy <= 74; fy += 3) {
    ctx.fillRect(24, fy, 2, 1)
    ctx.fillRect(68, fy, 2, 1)
  }

  drawGroundedShadow(ctx, 10, 67, 34, 4)
  drawSpriteAt(ctx, 'sofa2f', 10, 43, theme)
  drawGroundedShadow(ctx, 43, 71, 22, 3)
  drawSpriteAt(ctx, 'coffeeTable2f', 42, 55, theme)

  drawGroundedShadow(ctx, 161, 64, 36, 4)
  drawSpriteAt(ctx, 'bookcase2f', 160, 10, theme)
  drawGroundedShadow(ctx, 195, 65, 11, 3)
  drawSpriteAt(ctx, 'filingCabinet2f', 194, 43, theme)

  // Subtle blank brass architectural plaque frame (NO text!)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(207, 14, 18, 7)
  ctx.fillStyle = sceneColor('brs2')
  ctx.fillRect(208, 15, 16, 5)
  ctx.fillStyle = sceneColor('wn3')
  ctx.fillRect(209, 16, 14, 3)
  ctx.fillStyle = sceneColor('brs1')
  ctx.fillRect(211, 17, 10, 1)

  drawSpriteAt(ctx, 'elevatorDoor', 229, 12, theme)
  drawGroundedShadow(ctx, 204, 80, 24, 3)
  drawSpriteAt(ctx, 'easelWhiteboard', 202, 38, theme)
  drawCommanderStairwell(ctx, theme)
  drawOuterCutawayFrame(ctx, theme)
  return canvas
}
