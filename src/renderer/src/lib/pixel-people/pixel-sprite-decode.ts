// Compact palette-indexed sprite decoder, layered compositor, and bounded offscreen canvas cache.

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

/** Paints an indexed sprite layer onto an existing 1x art-pixel ctx with optional offset and top clip. */
export function drawIndexedLayer(
  ctx: CanvasRenderingContext2D,
  sprite: IndexedSprite,
  palette: PaletteMap,
  slotMap?: Readonly<Record<string, string>>,
  overrides?: PaletteMap,
  offsetX = 0,
  offsetY = 0,
  clipMinY = 0
): void {
  ctx.imageSmoothingEnabled = false
  const startY = Math.max(0, clipMinY)

  for (let y = startY; y < sprite.h; y++) {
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
          ctx.fillRect(runStart + offsetX, y + offsetY, x - runStart, 1)
        }
        runColor = color
        runStart = x
      }
    }
  }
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
  drawIndexedLayer(ctx, sprite, palette, slotMap, overrides)
  return canvas
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16)
  ]
}

/** Adds a crisp 4-connected 1px outline around all non-transparent pixels on a 1x canvas. */
export function applyPixelOutline(canvas: HTMLCanvasElement, outlineHex: string): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return
  }
  const { width: w, height: h } = canvas
  const img = ctx.getImageData(0, 0, w, h)
  const data = img.data
  const opaque = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] > 0) {
      opaque[i] = 1
    }
  }
  const [r, g, b] = parseHexRgb(outlineHex)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x
      if (opaque[idx]) {
        continue
      }
      const hasNeighbor =
        (x > 0 && opaque[idx - 1]) ||
        (x + 1 < w && opaque[idx + 1]) ||
        (y > 0 && opaque[idx - w]) ||
        (y + 1 < h && opaque[idx + w])
      if (hasNeighbor) {
        const p = idx * 4
        data[p] = r
        data[p + 1] = g
        data[p + 2] = b
        data[p + 3] = 255
      }
    }
  }
  ctx.putImageData(img, 0, 0)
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
