// Compact palette-indexed sprite decoder and bounded offscreen canvas cache.

export type IndexedSprite = {
  readonly w: number
  readonly h: number
  readonly legend: Readonly<Record<string, string>>
  readonly rows: readonly string[]
}

export type PaletteMap = Readonly<Record<string, string>>

export class BoundedCache<V> {
  private readonly map = new Map<string, V>()
  private readonly maxEntries: number

  constructor(maxEntries: number) {
    this.maxEntries = maxEntries
  }

  get(key: string): V | undefined {
    const val = this.map.get(key)
    if (val === undefined) {
      return undefined
    }
    this.map.delete(key)
    this.map.set(key, val)
    return val
  }

  set(key: string, value: V): void {
    if (this.map.has(key)) {
      this.map.delete(key)
    } else if (this.map.size >= this.maxEntries) {
      const oldest = this.map.keys().next().value
      if (oldest !== undefined) {
        this.map.delete(oldest)
      }
    }
    this.map.set(key, value)
  }

  clear(): void {
    this.map.clear()
  }
}

export function createPixelCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** Rasterizes a compact indexed-palette sprite to a 1x art-pixel offscreen canvas. */
export function rasterizeSprite(
  sprite: IndexedSprite,
  palette: PaletteMap,
  slotMap?: Readonly<Record<string, string>>,
  overrides?: PaletteMap
): HTMLCanvasElement {
  const canvas = createPixelCanvas(sprite.w, sprite.h)
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return canvas
  }
  ctx.imageSmoothingEnabled = false

  for (let y = 0; y < sprite.h; y++) {
    const row = sprite.rows[y]
    if (!row) {
      continue
    }
    let runStart = -1
    let runColor = ''
    for (let x = 0; x <= sprite.w; x++) {
      const ch = x < sprite.w ? row[x] : '.'
      let color = ''
      if (ch && ch !== '.') {
        const rawTok = sprite.legend[ch]
        if (rawTok) {
          const resolvedTok = slotMap?.[rawTok] ?? rawTok
          color = overrides?.[resolvedTok] ?? palette[resolvedTok] ?? ''
        }
      }
      if (color !== runColor) {
        if (runColor && runStart >= 0) {
          ctx.fillStyle = runColor
          ctx.fillRect(runStart, y, x - runStart, 1)
        }
        runColor = color
        runStart = x
      }
    }
  }
  return canvas
}

/** Draws a 1x art-pixel source canvas onto target ctx with strict integer nearest-neighbor scaling. */
export function blitPixelCanvas(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  x: number,
  y: number,
  scale: number,
  flipX = false
): void {
  const s = Math.max(1, Math.round(scale))
  const dx = Math.round(x)
  const dy = Math.round(y)
  const dw = source.width * s
  const dh = source.height * s
  ctx.save()
  ctx.imageSmoothingEnabled = false
  if (flipX) {
    ctx.translate(dx + dw, dy)
    ctx.scale(-1, 1)
    ctx.drawImage(source, 0, 0, source.width, source.height, 0, 0, dw, dh)
  } else {
    ctx.drawImage(source, 0, 0, source.width, source.height, dx, dy, dw, dh)
  }
  ctx.restore()
}
