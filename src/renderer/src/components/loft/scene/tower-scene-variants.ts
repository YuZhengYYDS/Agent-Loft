// Deterministic regular floor decor variants (1F-4F+) and stairwell cutaway painters.
import { sceneColor, type SceneTheme } from './tower-scene-palette'

export type RegularFloorVariant = {
  readonly painting: string
  readonly kanban: string
  readonly bookcase: string
  readonly sofa: string
  readonly leftPlant: string
  readonly rightPlant: string
  readonly cornerProp: 'cat' | 'lamp' | 'basket'
}

const REGULAR_VARIANTS: readonly RegularFloorVariant[] = [
  {
    painting: 'paintingSkew',
    kanban: 'kanban1f',
    bookcase: 'bookcase1f',
    sofa: 'sofa1f',
    leftPlant: 'plantSmall1f',
    rightPlant: 'plantLarge1f',
    cornerProp: 'cat'
  },
  {
    painting: 'paintingWave',
    kanban: 'kanbanV2',
    bookcase: 'bookcaseV2',
    sofa: 'sofaTerracotta',
    leftPlant: 'plantCactusSmall',
    rightPlant: 'plantSnake1f',
    cornerProp: 'lamp'
  },
  {
    painting: 'paintingBotanical',
    kanban: 'kanbanV3',
    bookcase: 'bookcaseV3',
    sofa: 'sofa1f',
    leftPlant: 'plantCactusSmall',
    rightPlant: 'plantLarge1f',
    cornerProp: 'basket'
  },
  {
    painting: 'paintingAutumn',
    kanban: 'kanbanV4',
    bookcase: 'bookcaseV4',
    sofa: 'sofaSage',
    leftPlant: 'plantSmall1f',
    rightPlant: 'plantSnake1f',
    cornerProp: 'lamp'
  }
]

/** Deterministic decor variant for any regular floor (cat strictly 1F only per spec-v1 §4). */
export function resolveRegularVariant(floor: number): RegularFloorVariant {
  const idx = (Math.max(1, Math.floor(floor)) - 1) % REGULAR_VARIANTS.length
  const base = REGULAR_VARIANTS[idx]
  if (floor !== 1 && base.cornerProp === 'cat') {
    return { ...base, cornerProp: 'basket' }
  }
  return base
}

export function drawCommanderStairwell(ctx: CanvasRenderingContext2D, theme: SceneTheme): void {
  ctx.fillStyle = sceneColor('wn4')
  ctx.fillRect(8, 128, 22, 24)
  if (theme === 'dark') {
    ctx.fillStyle = 'rgba(255, 214, 126, 0.16)'
    ctx.fillRect(8, 114, 44, 38)
    ctx.fillStyle = 'rgba(255, 226, 148, 0.24)'
    ctx.fillRect(9, 124, 28, 28)
  }
  ctx.fillStyle = theme === 'dark' ? 'rgba(255, 232, 156, 0.48)' : 'rgba(255, 232, 156, 0.32)'
  ctx.fillRect(9, 130, 18, 20)
  ctx.fillStyle = sceneColor('brs2')
  ctx.fillRect(11, 138, 8, 9)
  ctx.fillStyle = sceneColor('glow')
  ctx.fillRect(12, 139, 6, 7)
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(11, 137, 8, 1)
  ctx.fillRect(11, 147, 8, 1)

  for (let step = 0; step < 7; step++) {
    const sx = 8 + step * 5
    const sy = 112 + step * 6
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(sx, sy - 1, 19, 7)
    ctx.fillStyle = sceneColor('dk1')
    ctx.fillRect(sx, sy, 18, 2)
    ctx.fillStyle = sceneColor('dk2')
    ctx.fillRect(sx, sy + 2, 18, 2)
    ctx.fillStyle = sceneColor('dk4')
    ctx.fillRect(sx, sy + 4, 18, 2)
  }
  for (let post = 0; post < 7; post++) {
    const px = 10 + post * 6
    const py = 96 + post * 6
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(px - 1, py, 4, 17)
    ctx.fillStyle = sceneColor('dk2')
    ctx.fillRect(px, py, 2, 16)
    ctx.fillStyle = sceneColor('dk1')
    ctx.fillRect(px, py, 1, 15)
  }
  for (let i = 0; i < 42; i++) {
    const rx = 8 + i
    const ry = 94 + Math.floor(i * 0.92)
    ctx.fillStyle = sceneColor('O')
    ctx.fillRect(rx, ry - 1, 2, 5)
    ctx.fillStyle = sceneColor('dk1')
    ctx.fillRect(rx, ry, 2, 1)
    ctx.fillStyle = sceneColor('dk3')
    ctx.fillRect(rx, ry + 1, 2, 2)
  }
}

export function drawRegularStairwell(ctx: CanvasRenderingContext2D, theme: SceneTheme): void {
  if (theme === 'dark') {
    ctx.fillStyle = 'rgba(255, 214, 126, 0.14)'
    ctx.fillRect(8, 56, 36, 58)
  }
  ctx.fillStyle = sceneColor('O')
  ctx.fillRect(8, 60, 23, 52)
  ctx.fillStyle = sceneColor('dk3')
  ctx.fillRect(8, 61, 22, 50)
  ctx.fillStyle = sceneColor('dk1')
  ctx.fillRect(8, 61, 21, 2)
  ctx.fillStyle = sceneColor('wn5')
  ctx.fillRect(9, 64, 18, 46)
  ctx.fillStyle = theme === 'dark' ? 'rgba(255, 226, 148, 0.46)' : 'rgba(255, 226, 148, 0.28)'
  ctx.fillRect(10, 64, 15, 16)
  ctx.fillStyle = sceneColor('glow')
  ctx.fillRect(14, 67, 4, 4)

  for (let s = 0; s < 5; s++) {
    const sy = 102 - s * 7
    const sw = 17 - s * 2
    ctx.fillStyle = sceneColor('dk1')
    ctx.fillRect(9, sy, sw, 2)
    ctx.fillStyle = sceneColor('dk2')
    ctx.fillRect(9, sy + 2, sw, 2)
    ctx.fillStyle = sceneColor('dk4')
    ctx.fillRect(9, sy + 4, sw, 2)
  }
  ctx.fillStyle = sceneColor('dk2')
  ctx.fillRect(27, 62, 3, 49)
  ctx.fillStyle = sceneColor('dk1')
  ctx.fillRect(27, 62, 1, 49)
}
