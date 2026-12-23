// Canvas scene module for Living Pixel Tower: integer-scaled floors, cached backdrops, shared 10fps clock & motion.
import layoutsData from '../../../assets/pixel-tower/scene-layouts.json'
import { getCachedBackdrop, renderFloorSnapshot, sizeCanvas } from './tower-scene-cache'
import { currentTowerTick, subscribeTowerClock } from './tower-scene-clock'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  TOWER_GROUND_HEIGHT,
  TOWER_ROOF_HEIGHT,
  type CourierLayerHandle,
  type FloorScene,
  type FloorSceneHandle,
  type SceneCue,
  type SceneOptions,
  type StripSceneHandle,
  type TowerSceneAnchors,
  type TowerSceneModule
} from './tower-scene-contract'
import { createCourierLayer } from './tower-scene-courier'
import {
  CUE_DURATION,
  pruneStaleCues,
  resolveSeatMemberId,
  type ActiveCue
} from './tower-scene-cues'
import {
  ARRIVAL_TICKS,
  CONSTRUCTION_TICKS,
  renderFloorFrame,
  type MotionOverlay
} from './tower-scene-motion'
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'

export { renderFloorSnapshot }

const ANCHORS: TowerSceneAnchors = layoutsData.anchors

const COMPLETED_SETTLED_TICK = -Infinity

function updateCompletedMap(
  scene: FloorScene,
  completedSince: Map<string, number>,
  nonCompletedMembers: Set<string>,
  nowTick: number,
  animate: boolean
): void {
  const activeCompleted = new Set<string>()
  const nextNonCompleted = new Set<string>()
  const people = scene.kind === 'commander' ? [scene.commander] : scene.seats
  for (const person of people) {
    if (!person) {
      continue
    }
    if (person.status === 'completed') {
      activeCompleted.add(person.memberId)
      if (!animate) {
        completedSince.set(person.memberId, COMPLETED_SETTLED_TICK)
      } else if (!completedSince.has(person.memberId)) {
        completedSince.set(
          person.memberId,
          nonCompletedMembers.has(person.memberId) ? nowTick : COMPLETED_SETTLED_TICK
        )
      }
    } else {
      nextNonCompleted.add(person.memberId)
    }
  }
  for (const memberId of completedSince.keys()) {
    if (!activeCompleted.has(memberId)) {
      completedSince.delete(memberId)
    }
  }
  nonCompletedMembers.clear()
  for (const memberId of nextNonCompleted) {
    nonCompletedMembers.add(memberId)
  }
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
    const scale = sizeCanvas(canvas, TOWER_FLOOR_WIDTH, artHeight, options)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(getCachedBackdrop(kind, 0, options.theme, scale), 0, 0)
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
        nextOptions.devicePixelRatio !== options.devicePixelRatio ||
        nextOptions.animate !== options.animate
      options = nextOptions
      if (changed) {
        draw()
      }
    },
    setVisible(_visible: boolean): void {
      // Roof & ground strips are cached static architectural trim.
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
    const completedSince = new Map<string, number>()
    const nonCompletedMembers = new Set<string>()
    let activeCues: ActiveCue[] = []

    type ActiveMotion = { overlay: MotionOverlay; maxSteps: number; resolve: () => void }
    let activeMotion: ActiveMotion | null = null

    const finishMotion = (): void => {
      if (!activeMotion) {
        return
      }
      const done = activeMotion.resolve
      activeMotion = null
      done()
    }

    const render = (tick: number): void => {
      if (destroyed) {
        return
      }
      const scale = sizeCanvas(canvas, TOWER_FLOOR_WIDTH, TOWER_FLOOR_HEIGHT, options)
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        return
      }
      ctx.imageSmoothingEnabled = false
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      renderFloorFrame(
        ctx,
        scene,
        scale,
        options.theme,
        options.animate ? tick : 0,
        (k, f, t, s, sh) => getCachedBackdrop(k, f, t, s, sh),
        { animate: options.animate, completedSince },
        activeMotion?.overlay ?? null,
        activeCues
      )
    }

    const onTick = (tick: number): void => {
      if (activeMotion) {
        const nextStep = activeMotion.overlay.step + 1
        if (nextStep >= activeMotion.maxSteps) {
          finishMotion()
        } else {
          activeMotion.overlay = { ...activeMotion.overlay, step: nextStep }
        }
      }
      if (activeCues.length > 0) {
        activeCues = activeCues
          .map((item) => ({ ...item, step: item.step + 1 }))
          .filter((item) => item.step < CUE_DURATION[item.cue])
      }
      render(tick)
    }

    const syncClock = (): void => {
      const shouldTick = !destroyed && visible && options.animate
      if (shouldTick && !unsubscribeClock) {
        unsubscribeClock = subscribeTowerClock(onTick)
      } else if (!shouldTick && unsubscribeClock) {
        unsubscribeClock()
        unsubscribeClock = null
      }
    }

    const initialTick = options.animate ? currentTowerTick() : 0
    updateCompletedMap(scene, completedSince, nonCompletedMembers, initialTick, options.animate)
    render(initialTick)
    syncClock()

    return {
      update(nextScene: FloorScene, nextOptions: SceneOptions): void {
        if (destroyed) {
          return
        }
        scene = nextScene
        options = nextOptions
        const nowTick = options.animate ? currentTowerTick() : 0
        updateCompletedMap(scene, completedSince, nonCompletedMembers, nowTick, options.animate)
        if (!options.animate) {
          finishMotion()
          activeCues = []
        } else if (activeCues.length > 0) {
          activeCues = pruneStaleCues(activeCues, scene)
        }
        syncClock()
        render(nowTick)
      },
      setVisible(nextVisible: boolean): void {
        if (destroyed || visible === nextVisible) {
          return
        }
        visible = nextVisible
        if (!visible) {
          finishMotion()
          activeCues = []
        }
        syncClock()
      },
      playConstruction(): Promise<void> {
        if (destroyed || !options.animate || !visible) {
          return Promise.resolve()
        }
        finishMotion()
        return new Promise<void>((resolve) => {
          activeMotion = {
            overlay: { kind: 'construction', step: 0 },
            maxSteps: CONSTRUCTION_TICKS,
            resolve
          }
          render(currentTowerTick())
          syncClock()
        })
      },
      playArrival(seat: TowerSeatIndex | 'commander'): Promise<void> {
        if (destroyed || !options.animate || !visible) {
          return Promise.resolve()
        }
        if (resolveSeatMemberId(scene, seat) === null) {
          return Promise.resolve()
        }
        finishMotion()
        return new Promise<void>((resolve) => {
          activeMotion = {
            overlay: { kind: 'arrival', seat, step: 0 },
            maxSteps: ARRIVAL_TICKS,
            resolve
          }
          render(currentTowerTick())
          syncClock()
        })
      },
      playCue(seat: TowerSeatIndex | 'commander', cue: SceneCue): void {
        if (destroyed || !options.animate || !visible) {
          return
        }
        const memberId = resolveSeatMemberId(scene, seat)
        if (memberId === null) {
          return
        }
        activeCues = activeCues.filter((item) => !(item.seat === seat && item.cue === cue))
        activeCues.push({ seat, cue, step: 0, memberId })
        render(currentTowerTick())
        syncClock()
      },
      destroy(): void {
        destroyed = true
        finishMotion()
        activeCues = []
        completedSince.clear()
        nonCompletedMembers.clear()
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

  mountCourierLayer(host: HTMLElement, options: SceneOptions): CourierLayerHandle {
    return createCourierLayer(host, options)
  }
}
