// Canvas scene module for Living Pixel Tower: integer-scaled floors, cached backdrops, shared clock.
import layoutsData from '../../../assets/pixel-tower/scene-layouts.json'
import { BoundedCache, createPixelCanvas } from '../../../lib/pixel-people/pixel-sprite-decode'
import {
  buildCommanderFloorBackdrop,
  buildGroundBackdrop,
  buildRegularFloorBackdrop,
  buildRoofBackdrop
} from './tower-scene-backdrop'
import { currentTowerTick, subscribeTowerClock } from './tower-scene-clock'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  TOWER_GROUND_HEIGHT,
  TOWER_ROOF_HEIGHT,
  type CourierLayerHandle,
  type CourierRoute,
  type FloorScene,
  type FloorSceneHandle,
  type SceneCue,
  type SceneOptions,
  type StripSceneHandle,
  type TowerSceneAnchors,
  type TowerSceneModule
} from './tower-scene-contract'
import { paintCommanderDynamic, paintRegularDynamic } from './tower-scene-dynamic'
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'

const ART_VERSION = layoutsData.artVersion
const ANCHORS = layoutsData.anchors as TowerSceneAnchors

const backdropCache = new BoundedCache<HTMLCanvasElement>(48)

function normalizeScale(pixelScale: number): number {
  return Math.max(1, Math.floor(Number.isFinite(pixelScale) ? pixelScale : 1))
}

function sizeCanvas(
  canvas: HTMLCanvasElement,
  artWidth: number,
  artHeight: number,
  pixelScale: number
): number {
  const scale = normalizeScale(pixelScale)
  const targetW = artWidth * scale
  const targetH = artHeight * scale
  if (canvas.width !== targetW) {
    canvas.width = targetW
  }
  if (canvas.height !== targetH) {
    canvas.height = targetH
  }
  const dpr =
    typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1
  canvas.style.width = `${targetW / dpr}px`
  canvas.style.height = `${targetH / dpr}px`
  canvas.style.display = 'block'
  canvas.style.imageRendering = 'pixelated'
  return scale
}

function getCachedBackdrop(
  kind: 'regular' | 'commander' | 'roof' | 'ground',
  floor: number,
  theme: 'light' | 'dark',
  pixelScale: number
): HTMLCanvasElement {
  const scale = normalizeScale(pixelScale)
  const key = `${ART_VERSION}|${kind}|${floor}|${theme}|${scale}`
  const hit = backdropCache.get(key)
  if (hit) {
    return hit
  }
  const base =
    kind === 'regular'
      ? buildRegularFloorBackdrop(floor, theme)
      : kind === 'commander'
        ? buildCommanderFloorBackdrop(floor, theme)
        : kind === 'roof'
          ? buildRoofBackdrop(theme)
          : buildGroundBackdrop(theme)
  if (scale === 1) {
    backdropCache.set(key, base)
    return base
  }
  const scaled = createPixelCanvas(base.width * scale, base.height * scale)
  const sctx = scaled.getContext('2d')
  if (sctx) {
    sctx.imageSmoothingEnabled = false
    sctx.drawImage(base, 0, 0, scaled.width, scaled.height)
  }
  backdropCache.set(key, scaled)
  return scaled
}

function mountStrip(
  canvas: HTMLCanvasElement,
  kind: 'roof' | 'ground',
  artHeight: number,
  initialOptions: SceneOptions
): StripSceneHandle {
  let options = initialOptions
  let destroyed = false

  const draw = (): void => {
    if (destroyed) {
      return
    }
    const scale = sizeCanvas(canvas, TOWER_FLOOR_WIDTH, artHeight, options.pixelScale)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    const backdrop = getCachedBackdrop(kind, 0, options.theme, scale)
    ctx.drawImage(backdrop, 0, 0)
  }

  draw()

  return {
    update(nextOptions: SceneOptions): void {
      if (destroyed) {
        return
      }
      const changed =
        nextOptions.theme !== options.theme ||
        nextOptions.pixelScale !== options.pixelScale ||
        nextOptions.animate !== options.animate
      options = nextOptions
      if (changed) {
        draw()
      }
    },
    setVisible(_visible: boolean): void {
      // Static strip in M1; ambient cloud/plant motion arrives in M3.
    },
    destroy(): void {
      destroyed = true
      canvas.width = 0
      canvas.height = 0
    }
  }
}

export const towerScene: TowerSceneModule = {
  anchors: ANCHORS,

  pickPixelScale(availableCssWidth: number, devicePixelRatio: number): number {
    const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
    const availDevicePx = Math.max(0, availableCssWidth) * dpr
    return Math.max(1, Math.floor(availDevicePx / TOWER_FLOOR_WIDTH))
  },

  mountFloor(
    canvas: HTMLCanvasElement,
    initialScene: FloorScene,
    initialOptions: SceneOptions
  ): FloorSceneHandle {
    let scene = initialScene
    let options = initialOptions
    let visible = true
    let destroyed = false
    let unsubscribeClock: (() => void) | null = null

    const render = (tick: number): void => {
      if (destroyed) {
        return
      }
      const scale = sizeCanvas(canvas, TOWER_FLOOR_WIDTH, TOWER_FLOOR_HEIGHT, options.pixelScale)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        return
      }
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      const backdrop = getCachedBackdrop(scene.kind, scene.floor, options.theme, scale)
      ctx.drawImage(backdrop, 0, 0)

      const effectiveTick = options.animate ? tick : 0
      if (scene.kind === 'regular') {
        paintRegularDynamic(ctx, scene, scale, options.theme, effectiveTick)
      } else {
        paintCommanderDynamic(ctx, scene, scale, options.theme, effectiveTick)
      }
    }

    const syncClock = (): void => {
      const shouldTick = !destroyed && visible && options.animate
      if (shouldTick && !unsubscribeClock) {
        unsubscribeClock = subscribeTowerClock((tick) => {
          render(tick)
        })
      } else if (!shouldTick && unsubscribeClock) {
        unsubscribeClock()
        unsubscribeClock = null
      }
    }

    render(0)
    syncClock()

    return {
      update(nextScene: FloorScene, nextOptions: SceneOptions): void {
        if (destroyed) {
          return
        }
        scene = nextScene
        options = nextOptions
        syncClock()
        render(options.animate ? currentTowerTick() : 0)
      },
      setVisible(nextVisible: boolean): void {
        if (destroyed || visible === nextVisible) {
          return
        }
        visible = nextVisible
        syncClock()
      },
      playConstruction(): Promise<void> {
        // Deferred to M3; resolves immediately in M1.
        return Promise.resolve()
      },
      playArrival(_seat: TowerSeatIndex | 'commander'): Promise<void> {
        // Deferred to M3; resolves immediately in M1.
        return Promise.resolve()
      },
      playCue(_seat: TowerSeatIndex | 'commander', _cue: SceneCue): void {
        // Deferred to M5; no-op in M1.
      },
      destroy(): void {
        destroyed = true
        if (unsubscribeClock) {
          unsubscribeClock()
          unsubscribeClock = null
        }
        canvas.width = 0
        canvas.height = 0
      }
    }
  },

  mountRoof(canvas: HTMLCanvasElement, options: SceneOptions): StripSceneHandle {
    return mountStrip(canvas, 'roof', TOWER_ROOF_HEIGHT, options)
  },

  mountGround(canvas: HTMLCanvasElement, options: SceneOptions): StripSceneHandle {
    return mountStrip(canvas, 'ground', TOWER_GROUND_HEIGHT, options)
  },

  mountCourierLayer(_host: HTMLElement, _options: SceneOptions): CourierLayerHandle {
    // Deferred to M5; clean contract-compliant stub in M1.
    return {
      send(_route: CourierRoute): Promise<void> {
        return Promise.resolve()
      },
      update(_nextOptions: SceneOptions): void {
        // no-op in M1
      },
      destroy(): void {
        // no-op in M1
      }
    }
  }
}
