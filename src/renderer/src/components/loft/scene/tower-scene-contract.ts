// What the office's React shell asks of the canvas scene. The scene draws pixels; all text is DOM, laid over it by the shell.
import type { PixelPersonSpec } from '@/lib/pixel-people/pixel-people-contract'
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'

/** Art pixels. Every floor, regular or commander, is this size; the roof and the ground are as wide. */
export const TOWER_FLOOR_WIDTH = 384
export const TOWER_FLOOR_HEIGHT = 160
export const TOWER_ROOF_HEIGHT = 32
export const TOWER_GROUND_HEIGHT = 24

/** Art pixels. The scene keeps this box, centred under each seat's plate point, clear of every other desk's person and bubble; the shell keeps the name plate inside it. */
export const TOWER_PLATE_ZONE = { width: 44, height: 12 } as const

export type ScenePerson = {
  memberId: string
  person: PixelPersonSpec
  status: TowerStatus
  /** Draws the soft highlight on the desk; the purple name plate is the shell's. */
  selected: boolean
}

export type RegularFloorScene = {
  kind: 'regular'
  /** 1-based. Decor (plants, shelves, paintings, the view outside) varies with it; structure never does. */
  floor: number
  /** Five entries, indexed by seat: 0-2 back row left to right, 3-4 front row. Null is an empty desk. */
  seats: readonly (ScenePerson | null)[]
}

export type CommanderFloorScene = {
  kind: 'commander'
  floor: number
  /** Null while no commander is chosen: the office is drawn with an empty chair. */
  commander: ScenePerson | null
  /** Real team counts, drawn as notes on the whiteboard. Null draws an empty board. */
  board: { working: number; needsInput: number; failed: number; completed: number } | null
}

export type FloorScene = RegularFloorScene | CommanderFloorScene

export type SceneOptions = {
  theme: 'light' | 'dark'
  /** Canvas pixels per art pixel: a whole number of device pixels, the same for every floor. */
  pixelScale: number
  /** The display pixel ratio pixelScale was picked for; the scene derives CSS and courier backing sizes from this value. */
  devicePixelRatio: number
  /** False while animation is paused or the system asks for reduced motion: every frame is the still pose (settled pose for completed), and status changes still show at once. */
  animate: boolean
}

/** Art pixels inside one floor, origin at its top-left. */
export type ScenePoint = { x: number; y: number }
export type SceneRect = { x: number; y: number; width: number; height: number }

export type SeatAnchor = {
  /** Covers the person, chair and desk: the click target. */
  hit: SceneRect
  /** Top-centre of the name plate. */
  plate: ScenePoint
  /** Where a letter or file lands on, or leaves from, this desk. */
  desk: ScenePoint
}

export type TowerSceneAnchors = {
  /** Indexed by seat. */
  regularSeats: readonly SeatAnchor[]
  commanderSeat: SeatAnchor
  /** The commander's whiteboard: a click target. */
  commanderBoard: SceneRect
  /** Top-left of the floor label chip, the same on every floor. */
  floorLabel: ScenePoint
  /** Where the elevator door stands on every floor; letters between floors travel along this column. */
  elevator: ScenePoint
}

export type SceneCue = 'letter-in' | 'letter-out' | 'file-in' | 'file-out' | 'celebrate' | 'help'

export type FloorSceneHandle = {
  /** Cheap to call on every data change: redraws only what differs. */
  update(scene: FloorScene, options: SceneOptions): void
  /** A floor that is off screen stops animating and keeps its last frame; update() still applies. */
  setVisible(visible: boolean): void
  /** Synchronously paints the full empty room shell on frame 0, then brings in furniture and desks one by one with no people or status bubbles during construction. Resolves at once when animate is false. */
  playConstruction(): Promise<void>
  /** The member at this seat walks in and sits down. Resolves at once when animate is false. */
  playArrival(seat: TowerSeatIndex | 'commander'): Promise<void>
  /** A short reaction at a desk to a real event. Ignored when animate is false. */
  playCue(seat: TowerSeatIndex | 'commander', cue: SceneCue): void
  destroy(): void
}

export type StripSceneHandle = {
  update(options: SceneOptions): void
  setVisible(visible: boolean): void
  destroy(): void
}

export type CourierRoute = {
  kind: 'letter' | 'file'
  /** Tower art pixels: x inside the floor width, y from the top of the roof. */
  from: ScenePoint
  to: ScenePoint
}

export type CourierLayerHandle = {
  /** Flies one sprite along the elevator column and resolves when it lands. Resolves at once when animate is false. */
  send(route: CourierRoute): Promise<void>
  update(options: SceneOptions): void
  destroy(): void
}

/** The scene sizes each canvas itself: backing store from pixelScale, CSS size from options.devicePixelRatio. */
export type TowerSceneModule = {
  readonly anchors: TowerSceneAnchors
  /** The largest whole number of device pixels per art pixel that fits the width; at least 1. */
  pickPixelScale(availableCssWidth: number, devicePixelRatio: number): number
  mountFloor(canvas: HTMLCanvasElement, scene: FloorScene, options: SceneOptions): FloorSceneHandle
  mountRoof(canvas: HTMLCanvasElement, options: SceneOptions): StripSceneHandle
  mountGround(canvas: HTMLCanvasElement, options: SceneOptions): StripSceneHandle
  /** `host` is the positioned element that wraps roof, floors and ground. */
  mountCourierLayer(host: HTMLElement, options: SceneOptions): CourierLayerHandle
}
