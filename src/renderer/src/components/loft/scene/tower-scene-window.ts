// Panoramic skyline windows, 256x24 roof cornice strip, and 256x16 stone ground strip.
import { createPixelCanvas } from '../../../lib/pixel-people/pixel-sprite-decode'
import { TOWER_FLOOR_WIDTH, TOWER_GROUND_HEIGHT, TOWER_ROOF_HEIGHT } from './tower-scene-contract'
import { drawSpriteAt, sceneColor, type SceneTheme } from './tower-scene-palette'

const FAR_TOWERS = [
  [3, 16, 10],
  [16, 21, 9],
  [28, 15, 11],
  [42, 24, 10],
  [55, 18, 10],
  [68, 22, 9],
  [80, 17, 11],
  [93, 20, 10]
] as const

const NEAR_TOWERS = [
  [7, 13, 9],
  [21, 17, 9],
  [35, 14, 8],
  [48, 19, 10],
  [62, 15, 9],
  [75, 18, 10],
  [88, 14, 10]
] as const

const DUSK_STARS = [
  [10, 4],
  [30, 6],
  [54, 3],
  [78, 7],
  [94, 4]
] as const

export function drawPanoramicWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  panes: number,
  floorNum: number,
  theme: SceneTheme
): void {
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(x - 1, y - 1, w + 2, h + 3)
  ctx.fillStyle = sceneColor('dk2')
  ctx.fillRect(x, y, w, h + 1)
  ctx.fillStyle = sceneColor('dk1')
  ctx.fillRect(x, y, w, 1)

  const ix = x + 2
  const iy = y + 2
  const iw = w - 4
  const ih = h - 3
  const b1 = Math.floor(ih * 0.36)
  const b2 = Math.floor(ih * 0.7)

  ctx.fillStyle = sceneColor('sky1', theme)
  ctx.fillRect(ix, iy, iw, b1)
  ctx.fillStyle = sceneColor('sky2', theme)
  ctx.fillRect(ix, iy + b1, iw, b2 - b1)
  ctx.fillStyle = sceneColor('sky3', theme)
  ctx.fillRect(ix, iy + b2, iw, ih - b2)

  if (theme === 'dark') {
    ctx.fillStyle = sceneColor('glow')
    for (const [sx, sy] of DUSK_STARS) {
      if (sx < iw - 3 && sy < b1) {
        ctx.fillRect(ix + sx, iy + sy, 1, 1)
      }
    }
  }

  const cloudShift = (floorNum * 9) % 16
  const clouds = [
    [8 + cloudShift, 5, 16, 4],
    [46 + (cloudShift >> 1), 7, 18, 5],
    [80 - (cloudShift >> 1), 4, 15, 4]
  ]
  for (const [cx, cy, cw, ch] of clouds) {
    if (cx + cw < iw - 2) {
      ctx.fillStyle = sceneColor('cld3', theme)
      ctx.fillRect(ix + cx + 1, iy + cy + ch - 1, cw - 2, 1)
      ctx.fillStyle = sceneColor('cld2', theme)
      ctx.fillRect(ix + cx, iy + cy + 1, cw, ch - 2)
      ctx.fillStyle = sceneColor('cld1', theme)
      ctx.fillRect(ix + cx + 2, iy + cy, cw - 5, 2)
      ctx.fillRect(ix + cx + 4, iy + cy - 1, Math.max(3, cw - 9), 1)
    }
  }

  const baseLine = iy + ih
  const heightBoost = floorNum > 1 ? 4 : 0
  for (const [tx, th, tw] of FAR_TOWERS) {
    if (tx + tw <= iw) {
      const bh = Math.min(ih - 6, th + heightBoost)
      ctx.fillStyle = sceneColor('cty1', theme)
      ctx.fillRect(ix + tx, baseLine - bh, tw, bh)
    }
  }
  for (const [tx, th, tw] of NEAR_TOWERS) {
    if (tx + tw > iw) {
      continue
    }
    const bh = Math.min(ih - 7, th + (heightBoost >> 1))
    ctx.fillStyle = sceneColor('cty2', theme)
    ctx.fillRect(ix + tx, baseLine - bh, tw, bh)
    ctx.fillStyle = sceneColor('cty3', theme)
    ctx.fillRect(ix + tx + tw - 1, baseLine - bh, 1, bh)
    ctx.fillStyle = sceneColor('ctyW', theme)
    for (let wy = baseLine - bh + 2; wy < baseLine - 6; wy += 3) {
      for (let wx = ix + tx + 2; wx < ix + tx + tw - 2; wx += 3) {
        if ((wx + wy + floorNum) % 2 === 0 || theme === 'light') {
          ctx.fillRect(wx, wy, 1, 2)
        }
      }
    }
  }

  // Organic multi-layered rounded pixel treetop canopy
  const treeHi = theme === 'dark' ? '#3E6B47' : sceneColor('lf1')
  const treeMid = theme === 'dark' ? '#2A4F36' : sceneColor('lf2')
  const treeDk = theme === 'dark' ? '#1B3626' : sceneColor('lf3')
  const treeDeep = theme === 'dark' ? '#12241A' : sceneColor('lf4')
  const drawCluster = (cx: number, r: number, ch: number): void => {
    for (let dy = -ch; dy <= 0; dy++) {
      const yy = baseLine + dy
      if (yy < iy || yy >= baseLine) {
        continue
      }
      const ny = (dy + ch * 0.35) / Math.max(1, ch)
      const span = Math.round(r * Math.sqrt(Math.max(0, 1 - ny * ny * 0.85)))
      const x0 = Math.max(ix, cx - span)
      const x1 = Math.min(ix + iw, cx + span)
      if (x1 <= x0) {
        continue
      }
      ctx.fillStyle = dy > -2 ? treeDeep : dy > -ch + 3 ? treeDk : treeMid
      ctx.fillRect(x0, yy, x1 - x0, 1)
      if (dy < -ch + 4 && x1 - x0 > 2) {
        ctx.fillStyle = dy < -ch + 2 ? treeHi : treeMid
        ctx.fillRect(x0 + 1, yy, Math.max(2, Math.floor((x1 - x0) * 0.65)), 1)
      }
    }
  }
  for (let tx = 3; tx < iw; tx += 8) {
    drawCluster(ix + tx, 5 + ((tx * 5 + floorNum * 3) % 4), 5 + ((tx * 7 + floorNum * 5) % 5))
  }
  for (let tx = 7; tx < iw - 3; tx += 10) {
    drawCluster(ix + tx, 4 + ((tx * 3 + floorNum * 7) % 3), 4 + ((tx * 11 + floorNum * 2) % 4))
  }

  ctx.fillStyle = theme === 'dark' ? 'rgba(200, 215, 255, 0.08)' : 'rgba(255, 255, 255, 0.20)'
  for (let gx = ix + 8; gx < ix + iw - 8; gx += 24) {
    for (let k = 0; k < Math.min(12, ih - 3); k++) {
      ctx.fillRect(gx + k, iy + ih - 3 - k, 2, 1)
    }
  }

  // Mullions & projecting sunlit wooden sill
  const paneW = iw / panes
  const transomY = iy + Math.floor(ih * 0.45)
  ctx.fillStyle = sceneColor('dk2')
  ctx.fillRect(ix, transomY, iw, 2)
  ctx.fillStyle = sceneColor('dk4')
  ctx.fillRect(ix, transomY + 2, iw, 1)
  for (let p = 1; p < panes; p++) {
    const mx = Math.round(ix + p * paneW)
    ctx.fillStyle = sceneColor('dk1')
    ctx.fillRect(mx - 1, iy, 1, ih)
    ctx.fillStyle = sceneColor('dk2')
    ctx.fillRect(mx, iy, 2, ih)
  }
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(x - 2, y + h, w + 4, 3)
  ctx.fillStyle = sceneColor('dk1')
  ctx.fillRect(x - 1, y + h + 1, w + 2, 1)
  ctx.fillStyle = sceneColor('dk3')
  ctx.fillRect(x - 1, y + h + 2, w + 2, 1)
}

export function buildRoofBackdrop(theme: SceneTheme): HTMLCanvasElement {
  const canvas = createPixelCanvas(TOWER_FLOOR_WIDTH, TOWER_ROOF_HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }
  ctx.imageSmoothingEnabled = false

  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(4, 10, TOWER_FLOOR_WIDTH - 8, 14)
  ctx.fillStyle = sceneColor('rf1')
  ctx.fillRect(6, 11, TOWER_FLOOR_WIDTH - 12, 3)
  ctx.fillStyle = sceneColor('rf2')
  ctx.fillRect(5, 14, TOWER_FLOOR_WIDTH - 10, 4)
  ctx.fillStyle = sceneColor('rf3')
  ctx.fillRect(5, 18, TOWER_FLOOR_WIDTH - 10, 2)

  for (let tx = 12; tx < TOWER_FLOOR_WIDTH - 12; tx += 10) {
    ctx.fillStyle = sceneColor('rf3')
    ctx.fillRect(tx, 12, 1, 7)
    ctx.fillStyle = sceneColor('rf1')
    ctx.fillRect(tx + 1, 12, 1, 6)
  }

  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(0, 19, TOWER_FLOOR_WIDTH, 5)
  ctx.fillStyle = sceneColor('wf1')
  ctx.fillRect(1, 20, TOWER_FLOOR_WIDTH - 2, 1)
  ctx.fillStyle = sceneColor('wf2')
  ctx.fillRect(1, 21, TOWER_FLOOR_WIDTH - 2, 2)
  ctx.fillStyle = sceneColor('wf4')
  ctx.fillRect(1, 23, TOWER_FLOOR_WIDTH - 2, 1)

  drawSpriteAt(ctx, 'roofSkylight', 109, 4, theme)
  drawSpriteAt(ctx, 'roofPlanter', 22, 2, theme)
  drawSpriteAt(ctx, 'roofPlanter', 204, 2, theme)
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
  ctx.fillRect(0, 0, TOWER_FLOOR_WIDTH, 13)
  ctx.fillStyle = sceneColor('st1')
  ctx.fillRect(1, 1, TOWER_FLOOR_WIDTH - 2, 2)
  ctx.fillStyle = sceneColor('st2')
  ctx.fillRect(1, 3, TOWER_FLOOR_WIDTH - 2, 7)
  ctx.fillStyle = sceneColor('st3')
  ctx.fillRect(1, 10, TOWER_FLOOR_WIDTH - 2, 2)

  for (let bx = 18; bx < TOWER_FLOOR_WIDTH - 10; bx += 22) {
    ctx.fillStyle = sceneColor('st3')
    ctx.fillRect(bx, 3, 1, 7)
    ctx.fillStyle = sceneColor('st1')
    ctx.fillRect(bx + 1, 3, 1, 6)
  }
  ctx.fillStyle = sceneColor('st3')
  ctx.fillRect(2, 6, TOWER_FLOOR_WIDTH - 4, 1)

  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(102, 1, 52, 12)
  ctx.fillStyle = sceneColor('wf1')
  ctx.fillRect(103, 2, 50, 2)
  ctx.fillStyle = sceneColor('wf2')
  ctx.fillRect(103, 4, 50, 3)
  ctx.fillStyle = sceneColor('st1')
  ctx.fillRect(100, 7, 56, 2)
  ctx.fillStyle = sceneColor('st2')
  ctx.fillRect(100, 9, 56, 3)

  drawSpriteAt(ctx, 'groundBush', 10, 1, theme)
  drawSpriteAt(ctx, 'groundBush', 38, 2, theme)
  drawSpriteAt(ctx, 'groundBush', 194, 2, theme)
  drawSpriteAt(ctx, 'groundBush', 222, 1, theme)

  ctx.fillStyle = theme === 'dark' ? 'rgba(10, 8, 18, 0.45)' : 'rgba(56, 34, 24, 0.16)'
  ctx.fillRect(4, 13, TOWER_FLOOR_WIDTH - 8, 2)
  ctx.fillStyle = theme === 'dark' ? 'rgba(10, 8, 18, 0.22)' : 'rgba(56, 34, 24, 0.08)'
  ctx.fillRect(10, 15, TOWER_FLOOR_WIDTH - 20, 1)
  return canvas
}
