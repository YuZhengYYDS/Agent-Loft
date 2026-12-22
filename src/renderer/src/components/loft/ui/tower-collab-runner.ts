// Collaboration event deduplication, recency filtering, and tower art-pixel route computation.
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_ROOF_HEIGHT,
  type CourierRoute,
  type SceneCue,
  type ScenePoint,
  type TowerSceneAnchors
} from '../scene/tower-scene-contract'
import type { TowerFloorView, TowerMemberView } from '../tower-view-contract'

/** Events older than this window are recorded on the board but never animated on open. */
export const TOWER_COLLAB_STALE_MS = 10_000
/** Small future clock skew tolerance across hosts. */
export const TOWER_COLLAB_FUTURE_SKEW_MS = 5_000
/** Cap seen event IDs so long sessions never accumulate unbounded memory (P02). */
export const TOWER_COLLAB_DEDUP_LIMIT = 200
/** Cap live collaboration events retained in memory for the commander board. */
export const TOWER_COLLAB_FEED_LIMIT = 40

export type BoundedIdSet = {
  has: (id: string) => boolean
  add: (id: string) => void
  size: () => number
  clear: () => void
}

export function createBoundedIdSet(limit = TOWER_COLLAB_DEDUP_LIMIT): BoundedIdSet {
  const max = Math.max(1, limit)
  const set = new Set<string>()
  const queue: string[] = []
  return {
    has: (id) => set.has(id),
    add(id) {
      if (set.has(id)) {
        return
      }
      set.add(id)
      queue.push(id)
      while (queue.length > max) {
        const oldest = queue.shift()
        if (oldest !== undefined) {
          set.delete(oldest)
        }
      }
    },
    size: () => set.size,
    clear() {
      set.clear()
      queue.length = 0
    }
  }
}

export function isRecentCollabEvent(event: TowerCollabEvent, now: number): boolean {
  const age = now - event.at
  return age >= -TOWER_COLLAB_FUTURE_SKEW_MS && age <= TOWER_COLLAB_STALE_MS
}

export function shouldAnimateCollabEvent(
  event: TowerCollabEvent,
  options: {
    now: number
    animate: boolean
    eventAnimations: boolean
    alreadySeen: boolean
  }
): boolean {
  if (options.alreadySeen || !options.animate || !options.eventAnimations) {
    return false
  }
  return isRecentCollabEvent(event, options.now)
}

/** Computes a seated member's desk point in full-tower art pixels (y=0 at top of roof). */
export function computeMemberDeskTowerPoint(
  floors: readonly TowerFloorView[],
  member: TowerMemberView,
  anchors: TowerSceneAnchors
): ScenePoint | null {
  const floorIndexFromTop = floors.findIndex((entry) => entry.floor === member.floor)
  if (floorIndexFromTop === -1) {
    return null
  }
  const anchor =
    member.isCommander || member.seat === null
      ? anchors.commanderSeat
      : anchors.regularSeats[member.seat]
  if (!anchor) {
    return null
  }
  return {
    x: anchor.desk.x,
    y: TOWER_ROOF_HEIGHT + floorIndexFromTop * TOWER_FLOOR_HEIGHT + anchor.desk.y
  }
}

export type CollabPlaybackPlan = {
  route: CourierRoute | null
  sourceFloor: number | null
  sourceSeat: TowerSeatIndex | 'commander' | null
  sourceCue: SceneCue | null
  targetFloor: number | null
  targetSeat: TowerSeatIndex | 'commander' | null
  targetCue: SceneCue | null
  targetMemberId: string | null
  isTeamComplete?: boolean
}

function seatOf(member: TowerMemberView): TowerSeatIndex | 'commander' {
  return member.isCommander || member.seat === null ? 'commander' : member.seat
}

/**
 * Re-validates a collaboration landing cue against the live floor layout right before playback.
 * Mid-flight seat-change policy: if the recipient moved/swapped seats or left the office while
 * the courier was in flight, cancel the landing cue cleanly so the old seat's new occupant
 * never receives a cue meant for someone else.
 */
export function shouldPlayCollabLandingCue(
  plan: CollabPlaybackPlan,
  liveFloors: readonly TowerFloorView[]
): boolean {
  if (plan.targetFloor === null || plan.targetSeat === null || !plan.targetCue) {
    return false
  }
  if (plan.isTeamComplete) {
    return liveFloors.some(
      (floor) => floor.kind === 'commander' && floor.floor === plan.targetFloor
    )
  }
  if (!plan.targetMemberId) {
    return false
  }
  const floor = liveFloors.find((entry) => entry.floor === plan.targetFloor)
  if (!floor) {
    return false
  }
  if (plan.targetSeat === 'commander') {
    return floor.kind === 'commander' && floor.commander?.memberId === plan.targetMemberId
  }
  return floor.kind === 'regular' && floor.seats[plan.targetSeat]?.memberId === plan.targetMemberId
}

export function buildCollabPlaybackPlan(
  event: TowerCollabEvent,
  floors: readonly TowerFloorView[],
  memberById: ReadonlyMap<string, TowerMemberView>,
  anchors: TowerSceneAnchors
): CollabPlaybackPlan | null {
  const from = event.fromMemberId ? (memberById.get(event.fromMemberId) ?? null) : null
  const to = event.toMemberId ? (memberById.get(event.toMemberId) ?? null) : null

  if (event.kind === 'team-complete') {
    const commanderFloor = floors.find((entry) => entry.kind === 'commander')
    if (!commanderFloor) {
      return null
    }
    return {
      route: null,
      sourceFloor: null,
      sourceSeat: null,
      sourceCue: null,
      targetFloor: commanderFloor.floor,
      targetSeat: 'commander',
      targetCue: 'celebrate',
      targetMemberId: commanderFloor.commander?.memberId ?? null,
      isTeamComplete: true
    }
  }

  if (event.kind === 'accept') {
    const actor = to ?? from
    if (!actor) {
      return null
    }
    return {
      route: null,
      sourceFloor: null,
      sourceSeat: null,
      sourceCue: null,
      targetFloor: actor.floor,
      targetSeat: seatOf(actor),
      targetCue: 'letter-in',
      targetMemberId: actor.memberId
    }
  }

  const isFile = event.kind === 'result' || event.kind === 'handoff'
  const fromPoint = from ? computeMemberDeskTowerPoint(floors, from, anchors) : null
  const toPoint = to ? computeMemberDeskTowerPoint(floors, to, anchors) : null
  const route: CourierRoute | null =
    fromPoint && toPoint ? { kind: isFile ? 'file' : 'letter', from: fromPoint, to: toPoint } : null

  if (!from && !to) {
    return null
  }

  const sourceCue: SceneCue | null = !from
    ? null
    : event.kind === 'help-request'
      ? 'help'
      : isFile
        ? 'file-out'
        : 'letter-out'

  return {
    route,
    sourceFloor: from ? from.floor : null,
    sourceSeat: from ? seatOf(from) : null,
    sourceCue,
    targetFloor: to ? to.floor : null,
    targetSeat: to ? seatOf(to) : null,
    targetCue: to ? (isFile ? 'file-in' : 'letter-in') : null,
    targetMemberId: to ? to.memberId : null
  }
}

export function mergeCollabEventFeed(
  boardEvents: readonly TowerCollabEvent[],
  liveEvents: readonly TowerCollabEvent[]
): readonly TowerCollabEvent[] {
  const byId = new Map<string, TowerCollabEvent>()
  for (const event of liveEvents) {
    byId.set(event.id, event)
  }
  for (const event of boardEvents) {
    if (!byId.has(event.id)) {
      byId.set(event.id, event)
    }
  }
  return [...byId.values()].sort((a, b) => b.at - a.at).slice(0, TOWER_COLLAB_FEED_LIMIT)
}
