// Roof and ground foundation exterior strip painters with evening dusk dark-theme palette.
import { createPixelCanvas } from '../../../lib/pixel-people/pixel-sprite-decode'
import { TOWER_FLOOR_WIDTH, TOWER_GROUND_HEIGHT, TOWER_ROOF_HEIGHT } from './tower-scene-contract'
import {
  drawExteriorSpriteAt,
  exteriorColor,
  sceneColor,
  type SceneTheme
} from './tower-scene-palette'

// Exact glass pane x-spans inside roofSkylight placed at (165, 6), preserving wood mullions.
const SKYLIGHT_PANE_SPANS: readonly [number, number][] = [
  [170, 11],
  [182, 10],
  [193, 10],
  [204, 10]
]

export function buildRoofBackdrop(theme: SceneTheme): HTMLCanvasElement {
  const canvas = createPixelCanvas(TOWER_FLOOR_WIDTH, TOWER_ROOF_HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(6, 14, TOWER_FLOOR_WIDTH - 12, 18)
  ctx.fillStyle = exteriorColor('rf1', theme)
  ctx.fillRect(8, 15, TOWER_FLOOR_WIDTH - 16, 4)
  ctx.fillStyle = exteriorColor('rf2', theme)
  ctx.fillRect(7, 19, TOWER_FLOOR_WIDTH - 14, 5)
  ctx.fillStyle = exteriorColor('rf3', theme)
  ctx.fillRect(7, 24, TOWER_FLOOR_WIDTH - 14, 3)

  for (let tx = 16; tx < TOWER_FLOOR_WIDTH - 16; tx += 12) {
    ctx.fillStyle = exteriorColor('rf3', theme)
    ctx.fillRect(tx, 16, 1, 10)
    ctx.fillStyle = exteriorColor('rf1', theme)
    ctx.fillRect(tx + 1, 16, 1, 8)
  }
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(0, 26, TOWER_FLOOR_WIDTH, 6)
  ctx.fillStyle = exteriorColor('wf1', theme)
  ctx.fillRect(1, 27, TOWER_FLOOR_WIDTH - 2, 2)
  ctx.fillStyle = exteriorColor('wf2', theme)
  ctx.fillRect(1, 29, TOWER_FLOOR_WIDTH - 2, 2)
  ctx.fillStyle = exteriorColor('wf4', theme)
  ctx.fillRect(1, 31, TOWER_FLOOR_WIDTH - 2, 1)

  drawExteriorSpriteAt(ctx, 'roofSkylight', 165, 6, theme)
  if (theme === 'dark') {
    for (const [px, pw] of SKYLIGHT_PANE_SPANS) {
      ctx.fillStyle = 'rgba(255, 206, 128, 0.22)'
      ctx.fillRect(px, 15, pw, 1)
      ctx.fillStyle = 'rgba(255, 218, 138, 0.50)'
      ctx.fillRect(px, 16, pw, 1)
    }
  }
  drawExteriorSpriteAt(ctx, 'roofPlanter', 34, 4, theme)
  drawExteriorSpriteAt(ctx, 'roofPlanter', 308, 4, theme)
  return canvas
}

export function buildGroundBackdrop(theme: SceneTheme): HTMLCanvasElement {
  const canvas = createPixelCanvas(TOWER_FLOOR_WIDTH, TOWER_GROUND_HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(0, 0, TOWER_FLOOR_WIDTH, 19)
  ctx.fillStyle = exteriorColor('st1', theme)
  ctx.fillRect(1, 1, TOWER_FLOOR_WIDTH - 2, 3)
  ctx.fillStyle = exteriorColor('st2', theme)
  ctx.fillRect(1, 4, TOWER_FLOOR_WIDTH - 2, 10)
  ctx.fillStyle = exteriorColor('st3', theme)
  ctx.fillRect(1, 14, TOWER_FLOOR_WIDTH - 2, 4)

  for (let bx = 24; bx < TOWER_FLOOR_WIDTH - 12; bx += 28) {
    ctx.fillStyle = exteriorColor('st3', theme)
    ctx.fillRect(bx, 4, 1, 10)
    ctx.fillStyle = exteriorColor('st1', theme)
    ctx.fillRect(bx + 1, 4, 1, 9)
  }
  ctx.fillStyle = exteriorColor('st3', theme)
  ctx.fillRect(2, 9, TOWER_FLOOR_WIDTH - 4, 1)

  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(156, 2, 72, 17)
  ctx.fillStyle = exteriorColor('wf1', theme)
  ctx.fillRect(157, 3, 70, 3)
  ctx.fillStyle = exteriorColor('wf2', theme)
  ctx.fillRect(157, 6, 70, 5)
  ctx.fillStyle = exteriorColor('st1', theme)
  ctx.fillRect(154, 11, 76, 3)
  ctx.fillStyle = exteriorColor('st2', theme)
  ctx.fillRect(154, 14, 76, 4)

  if (theme === 'dark') {
    ctx.fillStyle = 'rgba(255, 224, 150, 0.24)'
    ctx.fillRect(163, 3, 58, 1)
    ctx.fillStyle = 'rgba(255, 232, 168, 0.16)'
    ctx.fillRect(171, 3, 42, 1)
    ctx.fillStyle = 'rgba(255, 214, 136, 0.12)'
    ctx.fillRect(167, 4, 50, 2)
    ctx.fillStyle = 'rgba(255, 208, 128, 0.12)'
    ctx.fillRect(166, 11, 52, 2)
  }

  drawExteriorSpriteAt(ctx, 'groundBush', 18, 2, theme)
  drawExteriorSpriteAt(ctx, 'groundBush', 54, 4, theme)
  drawExteriorSpriteAt(ctx, 'groundBush', 298, 4, theme)
  drawExteriorSpriteAt(ctx, 'groundBush', 332, 2, theme)

  ctx.fillStyle = theme === 'dark' ? 'rgba(6, 4, 12, 0.62)' : 'rgba(56, 34, 24, 0.16)'
  ctx.fillRect(6, 19, TOWER_FLOOR_WIDTH - 12, 3)
  ctx.fillStyle = theme === 'dark' ? 'rgba(6, 4, 12, 0.32)' : 'rgba(56, 34, 24, 0.08)'
  ctx.fillRect(14, 22, TOWER_FLOOR_WIDTH - 28, 2)
  return canvas
}
