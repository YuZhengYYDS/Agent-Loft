// Fixture-only architectural cutaway stand-in. Production code must never import this file.
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  TOWER_GROUND_HEIGHT,
  TOWER_ROOF_HEIGHT,
  type CourierLayerHandle,
  type FloorScene,
  type FloorSceneHandle,
  type SceneOptions,
  type StripSceneHandle,
  type TowerSceneAnchors,
  type TowerSceneModule
} from '../../scene/tower-scene-contract'
import { drawCommanderFloor, drawRegularFloor, fillArtRect } from './blueprint-rooms'
import { DARK_ROOM_PALETTE, LIGHT_ROOM_PALETTE } from './blueprint-styles'

const ANCHORS: TowerSceneAnchors = {
  regularSeats: [
    {
      hit: { x: 46, y: 38, width: 92, height: 54 },
      plate: { x: 96, y: 84 },
      desk: { x: 100, y: 68 }
    },
    {
      hit: { x: 152, y: 38, width: 92, height: 54 },
      plate: { x: 200, y: 84 },
      desk: { x: 200, y: 68 }
    },
    {
      hit: { x: 252, y: 38, width: 92, height: 54 },
      plate: { x: 299, y: 84 },
      desk: { x: 288, y: 68 }
    },
    {
      hit: { x: 92, y: 94, width: 96, height: 56 },
      plate: { x: 142, y: 140 },
      desk: { x: 152, y: 124 }
    },
    {
      hit: { x: 204, y: 94, width: 96, height: 56 },
      plate: { x: 253, y: 140 },
      desk: { x: 244, y: 124 }
    }
  ],
  commanderSeat: {
    hit: { x: 126, y: 50, width: 156, height: 86 },
    plate: { x: 204, y: 120 },
    desk: { x: 204, y: 104 }
  },
  commanderBoard: { x: 320, y: 58, width: 42, height: 64 },
  floorLabel: { x: 14, y: 10 },
  elevator: { x: 364, y: 80 }
}

function sizeCanvas(canvas: HTMLCanvasElement, artW: number, artH: number, scale: number): void {
  const targetW = artW * scale
  const targetH = artH * scale
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }
}

export const blueprintScene: TowerSceneModule = {
  anchors: ANCHORS,

  pickPixelScale(availableCssWidth: number, devicePixelRatio: number): number {
    const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
    const devicePx = Math.max(TOWER_FLOOR_WIDTH, Math.floor(availableCssWidth * safeDpr))
    return Math.max(1, Math.floor(devicePx / TOWER_FLOOR_WIDTH))
  },

  mountFloor(canvas, initialScene, initialOptions): FloorSceneHandle {
    let scene: FloorScene = initialScene
    let options: SceneOptions = initialOptions
    let visible = true
    let frame = 0
    let timer: number | null = null

    const render = (): void => {
      const s = Math.max(1, Math.floor(options.pixelScale))
      sizeCanvas(canvas, TOWER_FLOOR_WIDTH, TOWER_FLOOR_HEIGHT, s)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        return
      }
      ctx.imageSmoothingEnabled = false
      const palette = options.theme === 'dark' ? DARK_ROOM_PALETTE : LIGHT_ROOM_PALETTE
      const drawFrame = options.animate ? frame : 0
      if (scene.kind === 'commander') {
        drawCommanderFloor(ctx, scene, s, palette, drawFrame)
      } else {
        drawRegularFloor(ctx, scene, s, palette, drawFrame)
      }
    }

    const syncTimer = (): void => {
      if (timer !== null) {
        window.clearInterval(timer)
        timer = null
      }
      if (options.animate && visible) {
        timer = window.setInterval(() => {
          frame = (frame + 1) % 2
          render()
        }, 420)
      }
    }

    render()
    syncTimer()

    return {
      update(nextScene, nextOptions) {
        scene = nextScene
        options = nextOptions
        render()
        syncTimer()
      },
      setVisible(nextVisible) {
        if (visible !== nextVisible) {
          visible = nextVisible
          syncTimer()
        }
      },
      playConstruction: () => Promise.resolve(),
      playArrival: () => Promise.resolve(),
      playCue: () => {},
      destroy() {
        if (timer !== null) {
          window.clearInterval(timer)
          timer = null
        }
      }
    }
  },

  mountRoof(canvas, initialOptions): StripSceneHandle {
    const render = (opts: SceneOptions): void => {
      const s = Math.max(1, Math.floor(opts.pixelScale))
      sizeCanvas(canvas, TOWER_FLOOR_WIDTH, TOWER_ROOF_HEIGHT, s)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        return
      }
      ctx.imageSmoothingEnabled = false
      const p = opts.theme === 'dark' ? DARK_ROOM_PALETTE : LIGHT_ROOM_PALETTE
      fillArtRect(
        ctx,
        s,
        0,
        0,
        TOWER_FLOOR_WIDTH,
        TOWER_ROOF_HEIGHT,
        opts.theme === 'dark' ? '#15131D' : '#F6F5FA'
      )
      fillArtRect(ctx, s, 4, 14, TOWER_FLOOR_WIDTH - 8, 18, p.woodDark)
      fillArtRect(ctx, s, 6, 16, TOWER_FLOOR_WIDTH - 12, 14, p.woodMid)
      fillArtRect(ctx, s, 10, 20, TOWER_FLOOR_WIDTH - 20, 6, p.woodLight)
    }
    render(initialOptions)
    return { update: render, setVisible: () => {}, destroy: () => {} }
  },

  mountGround(canvas, initialOptions): StripSceneHandle {
    const render = (opts: SceneOptions): void => {
      const s = Math.max(1, Math.floor(opts.pixelScale))
      sizeCanvas(canvas, TOWER_FLOOR_WIDTH, TOWER_GROUND_HEIGHT, s)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        return
      }
      ctx.imageSmoothingEnabled = false
      const p = opts.theme === 'dark' ? DARK_ROOM_PALETTE : LIGHT_ROOM_PALETTE
      fillArtRect(ctx, s, 0, 0, TOWER_FLOOR_WIDTH, 10, p.woodDark)
      fillArtRect(ctx, s, 4, 2, TOWER_FLOOR_WIDTH - 8, 6, p.woodMid)
      fillArtRect(
        ctx,
        s,
        0,
        10,
        TOWER_FLOOR_WIDTH,
        14,
        opts.theme === 'dark' ? '#252230' : '#D9D6E3'
      )
    }
    render(initialOptions)
    return { update: render, setVisible: () => {}, destroy: () => {} }
  },

  mountCourierLayer(): CourierLayerHandle {
    return { send: () => Promise.resolve(), update: () => {}, destroy: () => {} }
  }
}
