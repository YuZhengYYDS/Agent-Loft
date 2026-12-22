// Panoramic skyline windows (elevation-aware + drifting clouds), roof strip, and ground strip.
import { createPixelCanvas } from '../../../lib/pixel-people/pixel-sprite-decode'
import { TOWER_FLOOR_WIDTH, TOWER_GROUND_HEIGHT, TOWER_ROOF_HEIGHT } from './tower-scene-contract'
import { drawSpriteAt, sceneColor, type SceneTheme } from './tower-scene-palette'

const FAR_TOWERS = [
  [4, 20, 14],
  [22, 26, 12],
  [38, 18, 16],
  [58, 30, 14],
  [76, 22, 15],
  [95, 28, 13],
  [112, 20, 16],
  [132, 25, 14]
] as const

const NEAR_TOWERS = [
  [10, 15, 12],
  [30, 21, 13],
  [50, 17, 11],
  [68, 23, 14],
  [88, 18, 13],
  [106, 22, 14],
  [126, 16, 15]
] as const

const DUSK_STARS = [
  [14, 5],
  [42, 8],
  [78, 4],
  [112, 9],
  [138, 6],
  [58, 6],
  [96, 5]
] as const

/** Draws drifting pixel clouds strictly inside the upper glass panes (1px drift every 14 ticks). */
export function drawDriftingWindowClouds(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  panes: number,
  floorNum: number,
  theme: SceneTheme,
  scale: number,
  tick: number
): void {
  const ix = x + 2
  const iy = y + 2
  const iw = w - 4
  const ih = h - 4
  const transomY = iy + Math.floor(ih * 0.45)
  const paneW = iw / panes
  const drift = Math.floor(tick / 14)
  const baseShift = (floorNum * 17) % iw
  const clouds = [
    [((10 + baseShift + drift) % (iw + 28)) - 24, 5, 22, 6],
    [((66 + baseShift + Math.floor(drift * 0.7)) % (iw + 32)) - 26, 9, 26, 7],
    [((118 + baseShift + Math.floor(drift * 1.2)) % (iw + 26)) - 22, 4, 20, 6]
  ]

  // Clip strictly inside each individual upper glass pane so clouds pass seamlessly behind mullions.
  for (let p = 0; p < panes; p++) {
    const px0 = p === 0 ? ix : Math.round(ix + p * paneW) + 3
    const px1 = p === panes - 1 ? ix + iw : Math.round(ix + (p + 1) * paneW) - 1
    const pw = px1 - px0
    const ph = Math.max(4, transomY - iy)
    if (pw <= 0) {
      continue
    }
    ctx.save()
    ctx.beginPath()
    ctx.rect(px0 * scale, iy * scale, pw * scale, ph * scale)
    ctx.clip()

    for (const [cx, cy, cw, ch] of clouds) {
      const rx = ix + cx
      const ry = iy + cy
      ctx.fillStyle = sceneColor('cld3', theme)
      ctx.fillRect((rx + 1) * scale, (ry + ch - 2) * scale, (cw - 2) * scale, 2 * scale)
      ctx.fillStyle = sceneColor('cld2', theme)
      ctx.fillRect(rx * scale, (ry + 2) * scale, cw * scale, (ch - 3) * scale)
      ctx.fillStyle = sceneColor('cld1', theme)
      ctx.fillRect((rx + 3) * scale, ry * scale, (cw - 7) * scale, 3 * scale)
      ctx.fillRect((rx + 6) * scale, (ry - 1) * scale, Math.max(4, cw - 13) * scale, 2 * scale)
    }
    ctx.restore()
  }
}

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
  ctx.fillRect(x - 1, y - 1, w + 2, h + 4)
  ctx.fillStyle = sceneColor('dk2')
  ctx.fillRect(x, y, w, h + 2)
  ctx.fillStyle = sceneColor('dk1')
  ctx.fillRect(x, y, w, 1)

  const ix = x + 2
  const iy = y + 2
  const iw = w - 4
  const ih = h - 4
  const elevation = Math.max(0, Math.min(4, floorNum - 1))
  const b1 = Math.floor(ih * (0.36 + elevation * 0.03))
  const b2 = Math.floor(ih * (0.7 + elevation * 0.03))

  ctx.fillStyle = sceneColor('sky1', theme)
  ctx.fillRect(ix, iy, iw, b1)
  ctx.fillStyle = sceneColor('sky2', theme)
  ctx.fillRect(ix, iy + b1, iw, b2 - b1)
  ctx.fillStyle = sceneColor('sky3', theme)
  ctx.fillRect(ix, iy + b2, iw, ih - b2)

  if (theme === 'dark') {
    ctx.fillStyle = sceneColor('glow')
    for (const [sx, sy] of DUSK_STARS) {
      if (sx < iw - 4 && sy < b1) {
        ctx.fillRect(ix + sx, iy + sy, 1, 1)
      }
    }
  }

  // Elevation progression: higher floors reveal taller distant skyline & receding horizon haze
  const baseLine = iy + ih
  const farBoost = elevation * 3
  const nearBoost = elevation === 0 ? 0 : elevation === 1 ? 3 : elevation === 2 ? 5 : 4
  const towerShift = (elevation * 9) % 20
  for (const [tx0, th, tw] of FAR_TOWERS) {
    const tx = (tx0 + towerShift) % Math.max(1, iw - tw)
    const bh = Math.min(ih - 8, th + farBoost)
    ctx.fillStyle = sceneColor('cty1', theme)
    ctx.fillRect(ix + tx, baseLine - bh, tw, bh)
  }
  for (const [tx, th, tw] of NEAR_TOWERS) {
    if (tx + tw > iw) {
      continue
    }
    const bh = Math.min(ih - 10, th + nearBoost)
    ctx.fillStyle = sceneColor('cty2', theme)
    ctx.fillRect(ix + tx, baseLine - bh, tw, bh)
    ctx.fillStyle = sceneColor('cty3', theme)
    ctx.fillRect(ix + tx + tw - 2, baseLine - bh, 2, bh)
    ctx.fillStyle = sceneColor('ctyW', theme)
    const winStop = elevation >= 3 ? baseLine - 4 : baseLine - 9
    for (let wy = baseLine - bh + 3; wy < winStop; wy += 4) {
      for (let wx = ix + tx + 2; wx < ix + tx + tw - 3; wx += 3) {
        if ((wx + wy + floorNum) % 2 === 0 || theme === 'light') {
          ctx.fillRect(wx, wy, 2, 2)
        }
      }
    }
  }

  // Treeline recedes smoothly with floor elevation (full canopy on 1F, shorter on 2F, tips on 3F, above treeline on 4F+)
  if (elevation < 3) {
    const canopyScale = elevation === 0 ? 1 : elevation === 1 ? 0.65 : 0.35
    const treeHi = theme === 'dark' ? '#3E6B47' : sceneColor('lf1')
    const treeMid = theme === 'dark' ? '#2A4F36' : sceneColor('lf2')
    const treeDk = theme === 'dark' ? '#1B3626' : sceneColor('lf3')
    const treeDeep = theme === 'dark' ? '#12241A' : sceneColor('lf4')
    const drawCluster = (cx: number, r: number, ch: number): void => {
      const scaledH = Math.max(3, Math.round(ch * canopyScale))
      for (let dy = -scaledH; dy <= 0; dy++) {
        const yy = baseLine + dy
        if (yy < iy || yy >= baseLine) {
          continue
        }
        const ny = (dy + scaledH * 0.35) / Math.max(1, scaledH)
        const span = Math.round(r * Math.sqrt(Math.max(0, 1 - ny * ny * 0.85)))
        const x0 = Math.max(ix, cx - span)
        const x1 = Math.min(ix + iw, cx + span)
        if (x1 <= x0) {
          continue
        }
        ctx.fillStyle = dy > -3 ? treeDeep : dy > -scaledH + 4 ? treeDk : treeMid
        ctx.fillRect(x0, yy, x1 - x0, 1)
        if (dy < -scaledH + 5 && x1 - x0 > 3) {
          ctx.fillStyle = dy < -scaledH + 3 ? treeHi : treeMid
          ctx.fillRect(x0 + 1, yy, Math.max(2, Math.floor((x1 - x0) * 0.65)), 1)
        }
      }
    }
    for (let tx = 4; tx < iw; tx += 11) {
      drawCluster(ix + tx, 7 + ((tx * 5 + floorNum * 3) % 5), 7 + ((tx * 7 + floorNum * 5) % 7))
    }
    for (let tx = 9; tx < iw - 4; tx += 13) {
      drawCluster(ix + tx, 6 + ((tx * 3 + floorNum * 7) % 4), 5 + ((tx * 11 + floorNum * 2) % 5))
    }
  } else {
    // High-floor distant horizon mist band
    ctx.fillStyle = theme === 'dark' ? 'rgba(92, 82, 134, 0.28)' : 'rgba(225, 242, 255, 0.34)'
    ctx.fillRect(ix, baseLine - 5, iw, 5)
  }

  // Subtle diagonal glass highlight streaks
  ctx.fillStyle = theme === 'dark' ? 'rgba(200, 215, 255, 0.08)' : 'rgba(255, 255, 255, 0.20)'
  for (let gx = ix + 10; gx < ix + iw - 10; gx += 34) {
    for (let k = 0; k < Math.min(18, ih - 4); k++) {
      ctx.fillRect(gx + k, iy + ih - 4 - k, 2, 1)
    }
  }

  // Wooden mullions + projecting window sill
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
    ctx.fillStyle = sceneColor('dk4')
    ctx.fillRect(mx + 2, iy, 1, ih)
  }
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(x - 3, y + h, w + 6, 4)
  ctx.fillStyle = sceneColor('dk1')
  ctx.fillRect(x - 2, y + h + 1, w + 4, 1)
  ctx.fillStyle = sceneColor('dk3')
  ctx.fillRect(x - 2, y + h + 2, w + 4, 1)
}

export function buildRoofBackdrop(theme: SceneTheme): HTMLCanvasElement {
  const canvas = createPixelCanvas(TOWER_FLOOR_WIDTH, TOWER_ROOF_HEIGHT)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }
  ctx.imageSmoothingEnabled = false
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(6, 14, TOWER_FLOOR_WIDTH - 12, 18)
  ctx.fillStyle = sceneColor('rf1')
  ctx.fillRect(8, 15, TOWER_FLOOR_WIDTH - 16, 4)
  ctx.fillStyle = sceneColor('rf2')
  ctx.fillRect(7, 19, TOWER_FLOOR_WIDTH - 14, 5)
  ctx.fillStyle = sceneColor('rf3')
  ctx.fillRect(7, 24, TOWER_FLOOR_WIDTH - 14, 3)

  for (let tx = 16; tx < TOWER_FLOOR_WIDTH - 16; tx += 12) {
    ctx.fillStyle = sceneColor('rf3')
    ctx.fillRect(tx, 16, 1, 10)
    ctx.fillStyle = sceneColor('rf1')
    ctx.fillRect(tx + 1, 16, 1, 8)
  }
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(0, 26, TOWER_FLOOR_WIDTH, 6)
  ctx.fillStyle = sceneColor('wf1')
  ctx.fillRect(1, 27, TOWER_FLOOR_WIDTH - 2, 2)
  ctx.fillStyle = sceneColor('wf2')
  ctx.fillRect(1, 29, TOWER_FLOOR_WIDTH - 2, 2)
  ctx.fillStyle = sceneColor('wf4')
  ctx.fillRect(1, 31, TOWER_FLOOR_WIDTH - 2, 1)

  drawSpriteAt(ctx, 'roofSkylight', 165, 6, theme)
  drawSpriteAt(ctx, 'roofPlanter', 34, 4, theme)
  drawSpriteAt(ctx, 'roofPlanter', 308, 4, theme)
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
  ctx.fillStyle = sceneColor('st1')
  ctx.fillRect(1, 1, TOWER_FLOOR_WIDTH - 2, 3)
  ctx.fillStyle = sceneColor('st2')
  ctx.fillRect(1, 4, TOWER_FLOOR_WIDTH - 2, 10)
  ctx.fillStyle = sceneColor('st3')
  ctx.fillRect(1, 14, TOWER_FLOOR_WIDTH - 2, 4)

  for (let bx = 24; bx < TOWER_FLOOR_WIDTH - 12; bx += 28) {
    ctx.fillStyle = sceneColor('st3')
    ctx.fillRect(bx, 4, 1, 10)
    ctx.fillStyle = sceneColor('st1')
    ctx.fillRect(bx + 1, 4, 1, 9)
  }
  ctx.fillStyle = sceneColor('st3')
  ctx.fillRect(2, 9, TOWER_FLOOR_WIDTH - 4, 1)

  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(156, 2, 72, 17)
  ctx.fillStyle = sceneColor('wf1')
  ctx.fillRect(157, 3, 70, 3)
  ctx.fillStyle = sceneColor('wf2')
  ctx.fillRect(157, 6, 70, 5)
  ctx.fillStyle = sceneColor('st1')
  ctx.fillRect(154, 11, 76, 3)
  ctx.fillStyle = sceneColor('st2')
  ctx.fillRect(154, 14, 76, 4)

  drawSpriteAt(ctx, 'groundBush', 18, 2, theme)
  drawSpriteAt(ctx, 'groundBush', 54, 4, theme)
  drawSpriteAt(ctx, 'groundBush', 298, 4, theme)
  drawSpriteAt(ctx, 'groundBush', 332, 2, theme)

  ctx.fillStyle = theme === 'dark' ? 'rgba(10, 8, 18, 0.45)' : 'rgba(56, 34, 24, 0.16)'
  ctx.fillRect(6, 19, TOWER_FLOOR_WIDTH - 12, 3)
  ctx.fillStyle = theme === 'dark' ? 'rgba(10, 8, 18, 0.22)' : 'rgba(56, 34, 24, 0.08)'
  ctx.fillRect(14, 22, TOWER_FLOOR_WIDTH - 28, 2)
  return canvas
}
