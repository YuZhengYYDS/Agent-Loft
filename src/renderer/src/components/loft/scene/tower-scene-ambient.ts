// Subtle 10fps ambient animations: drifting clouds, swaying plants, 1F sleeping cat, coffee steam, monitor flicker & evening pools.
import { resolveRegularVariant } from './tower-scene-backdrop'
import { getSceneSprite, sceneColor, type SceneTheme } from './tower-scene-palette'
import { drawDriftingWindowClouds } from './tower-scene-window'
import type { ScenePerson } from './tower-scene-contract'

function drawSwayingPlant(
  ctx: CanvasRenderingContext2D,
  name: string,
  x: number,
  y: number,
  swaySplitY: number,
  scale: number,
  theme: SceneTheme,
  tick: number,
  phase: number
): void {
  const spr = getSceneSprite(name, theme)
  if (!spr) {
    return
  }
  ctx.imageSmoothingEnabled = false
  const sway = tick > 0 && Math.floor((tick + phase) / 18) % 2 === 1 ? 1 : 0
  const topH = Math.min(spr.height, Math.max(0, swaySplitY))
  const botH = spr.height - topH

  if (botH > 0) {
    ctx.drawImage(
      spr,
      0,
      topH,
      spr.width,
      botH,
      x * scale,
      (y + topH) * scale,
      spr.width * scale,
      botH * scale
    )
  }
  if (topH > 0) {
    ctx.drawImage(
      spr,
      0,
      0,
      spr.width,
      topH,
      (x + sway) * scale,
      y * scale,
      spr.width * scale,
      topH * scale
    )
  }
}

function drawShadowScaled(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number
): void {
  ctx.fillStyle = 'rgba(56, 34, 24, 0.24)'
  ctx.fillRect((x + 1) * scale, y * scale, Math.max(0, w - 2) * scale, h * scale)
}

/** 1F-only sleeping orange tabby cat: gentle 1px breath, tail-tip wag & rising pixel sleep puffs (NO text!). */
function drawSleepingCat(
  ctx: CanvasRenderingContext2D,
  scale: number,
  theme: SceneTheme,
  tick: number
): void {
  const x = 289
  const y = 124
  drawShadowScaled(ctx, 290, 147, 44, 4, scale)
  const spr = getSceneSprite('catRug1f', theme)
  if (!spr) {
    return
  }
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(spr, x * scale, y * scale, spr.width * scale, spr.height * scale)

  // Subtle 1px breathing rise on cat back every 16 ticks
  const breath = tick > 0 && Math.floor(tick / 16) % 2 === 1
  if (breath) {
    ctx.fillStyle = sceneColor('ct1')
    ctx.fillRect((x + 21) * scale, (y + 10) * scale, 7 * scale, scale)
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect((x + 21) * scale, (y + 9) * scale, 7 * scale, scale)
  }

  // Gentle tail-tip wag every 12 ticks
  const wag = tick > 0 && Math.floor(tick / 12) % 4 === 2
  if (wag) {
    ctx.fillStyle = sceneColor('ctB')
    ctx.fillRect((x + 35) * scale, (y + 16) * scale, 2 * scale, scale)
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect((x + 35) * scale, (y + 15) * scale, 2 * scale, scale)
  }

  // Tiny drifting pixel sleep puffs (pure dots, zero letters!)
  const puffPhase = tick > 0 ? Math.floor(tick / 7) % 4 : 0
  const p1y = y + 6 - Math.floor(puffPhase / 2)
  const p2y = y + 3 - (puffPhase % 2)
  ctx.fillStyle = theme === 'dark' ? 'rgba(255, 250, 236, 0.72)' : 'rgba(255, 253, 248, 0.90)'
  ctx.fillRect((x + 26) * scale, p1y * scale, 2 * scale, 2 * scale)
  ctx.fillRect((x + 30 + (puffPhase % 2)) * scale, p2y * scale, 2 * scale, 2 * scale)
  ctx.fillStyle = theme === 'dark' ? 'rgba(200, 210, 232, 0.45)' : 'rgba(200, 195, 185, 0.65)'
  ctx.fillRect((x + 27) * scale, (p1y + 1) * scale, scale, scale)
}

/** Delicate translucent cream steam wisps rising from warm coffee mugs. */
export function drawCoffeeSteam(
  ctx: CanvasRenderingContext2D,
  mugX: number,
  mugY: number,
  scale: number,
  tick: number,
  phase: number
): void {
  const step = tick > 0 ? Math.floor((tick + phase) / 5) % 4 : 0
  const sx = mugX + 2 + (step % 2)
  const sy1 = mugY - 2 - step
  const sy2 = mugY - 4 - ((step + 2) % 4)
  ctx.fillStyle = 'rgba(255, 252, 242, 0.56)'
  ctx.fillRect(sx * scale, sy1 * scale, scale, 2 * scale)
  ctx.fillStyle = 'rgba(255, 252, 242, 0.30)'
  ctx.fillRect((sx + (step % 2 === 0 ? 1 : -1)) * scale, sy2 * scale, scale, scale)
}

/** Subtle code-line cursor blink & soft dark-mode monitor screen light pool on desk surface. */
export function drawMonitorAmbient(
  ctx: CanvasRenderingContext2D,
  monitorX: number,
  monitorY: number,
  isExec: boolean,
  person: ScenePerson | null,
  scale: number,
  theme: SceneTheme,
  tick: number,
  phase: number
): void {
  if (person && person.status === 'offline') {
    return
  }
  const active =
    person === null ||
    person.status === 'running' ||
    person.status === 'thinking' ||
    person.status === 'reviewing'

  if (active && tick > 0) {
    const blink = Math.floor((tick + phase) / 5) % 3
    const cx = monitorX + (isExec ? 6 + blink * 4 : 5 + blink * 3)
    const cy = monitorY + (isExec ? 6 + (blink % 2) * 3 : 5 + (blink % 2) * 2)
    ctx.fillStyle = blink === 1 ? '#FFF29C' : '#78D1BE'
    ctx.fillRect(cx * scale, cy * scale, 2 * scale, scale)
  }

  if (theme === 'dark') {
    ctx.fillStyle = active ? 'rgba(138, 206, 232, 0.14)' : 'rgba(138, 172, 210, 0.08)'
    const gw = isExec ? 24 : 18
    ctx.fillRect((monitorX + 2) * scale, (monitorY + 14) * scale, gw * scale, 5 * scale)
  }
}

export function paintRegularAmbientBack(
  ctx: CanvasRenderingContext2D,
  floor: number,
  scale: number,
  theme: SceneTheme,
  tick: number,
  showDecor = true
): void {
  drawDriftingWindowClouds(ctx, 46, 16, 150, 44, 4, floor, theme, scale, tick)
  if (!showDecor) {
    return
  }
  // Sunlit window-sill plant at x=134 (clear of occupied Seat 1!)
  drawShadowScaled(ctx, 136, 59, 10, 2, scale)
  drawSwayingPlant(ctx, 'sillPlant', 134, 41, 11, scale, theme, tick, 5)
}

export function paintRegularAmbientFront(
  ctx: CanvasRenderingContext2D,
  floor: number,
  scale: number,
  theme: SceneTheme,
  tick: number,
  showPlants = true
): void {
  const variant = resolveRegularVariant(floor)
  if (showPlants) {
    drawShadowScaled(ctx, 25, 114, 22, 4, scale)
    drawSwayingPlant(ctx, variant.leftPlant, 22, 82, 20, scale, theme, tick, 11)
    drawShadowScaled(ctx, 338, 146, 34, 5, scale)
    drawSwayingPlant(ctx, variant.rightPlant, 336, 96, 32, scale, theme, tick, 3)
  }

  if (variant.cornerProp === 'cat') {
    drawSleepingCat(ctx, scale, theme, tick)
  } else if (variant.cornerProp === 'lamp' && theme === 'dark') {
    // Warm cozy golden lamp pool on 2F/4F floor lamp in dark mode
    ctx.fillStyle = 'rgba(255, 222, 128, 0.14)'
    ctx.fillRect(288 * scale, 118 * scale, 46 * scale, 30 * scale)
    ctx.fillStyle = 'rgba(255, 234, 156, 0.20)'
    ctx.fillRect(295 * scale, 122 * scale, 32 * scale, 22 * scale)
    ctx.fillStyle = 'rgba(255, 246, 196, 0.24)'
    ctx.fillRect(302 * scale, 107 * scale, 18 * scale, 11 * scale)
  }
}

export function paintCommanderAmbientBack(
  ctx: CanvasRenderingContext2D,
  floor: number,
  scale: number,
  theme: SceneTheme,
  tick: number,
  showPlants = true
): void {
  drawDriftingWindowClouds(ctx, 84, 14, 158, 60, 4, Math.max(4, floor), theme, scale, tick)
  if (showPlants) {
    drawShadowScaled(ctx, 48, 76, 30, 5, scale)
    drawSwayingPlant(ctx, 'monstera2f', 43, 22, 36, scale, theme, tick, 7)
  }
}
