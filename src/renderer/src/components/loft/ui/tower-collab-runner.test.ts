import { describe, expect, it } from 'vitest'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import { TOWER_FLOOR_HEIGHT, TOWER_ROOF_HEIGHT } from '../scene/tower-scene-contract'
import { sampleTowerView } from '../tower-sample-view'
import { blueprintScene } from './fixture-support/blueprint-scene'
import {
  buildCollabPlaybackPlan,
  createBoundedIdSet,
  shouldAnimateCollabEvent,
  TOWER_COLLAB_STALE_MS
} from './tower-collab-runner'
import { diffTowerFloors } from './tower-floor-choreography'

describe('collaboration event gating, dedup, and route calculation', () => {
  const baseEvent: TowerCollabEvent = {
    id: 'evt-1',
    kind: 'dispatch',
    at: 1_000_000,
    fromMemberId: 'sample-c',
    toMemberId: 'sample-r01',
    title: 'Draw 1F scene',
    evidence: 'orchestration-message'
  }

  it('enforces bounded dedup without unbounded growth', () => {
    const seen = createBoundedIdSet(3)
    seen.add('a')
    seen.add('b')
    seen.add('c')
    seen.add('d')
    expect(seen.size()).toBe(3)
    expect(seen.has('a')).toBe(false)
    expect(seen.has('b')).toBe(true)
    expect(seen.has('d')).toBe(true)
  })

  it('animates only recent unseen events when both animate and eventAnimations are enabled', () => {
    expect(
      shouldAnimateCollabEvent(baseEvent, {
        now: baseEvent.at + 2_000,
        animate: true,
        eventAnimations: true,
        alreadySeen: false
      })
    ).toBe(true)

    // Stale event (> 10s old) is never replayed
    expect(
      shouldAnimateCollabEvent(baseEvent, {
        now: baseEvent.at + TOWER_COLLAB_STALE_MS + 1,
        animate: true,
        eventAnimations: true,
        alreadySeen: false
      })
    ).toBe(false)

    // Duplicate or paused/disabled toggles never animate
    expect(
      shouldAnimateCollabEvent(baseEvent, {
        now: baseEvent.at + 100,
        animate: false,
        eventAnimations: true,
        alreadySeen: false
      })
    ).toBe(false)
    expect(
      shouldAnimateCollabEvent(baseEvent, {
        now: baseEvent.at + 100,
        animate: true,
        eventAnimations: false,
        alreadySeen: false
      })
    ).toBe(false)
    expect(
      shouldAnimateCollabEvent(baseEvent, {
        now: baseEvent.at + 100,
        animate: true,
        eventAnimations: true,
        alreadySeen: true
      })
    ).toBe(false)
  })

  it('computes exact tower art-pixel route coordinates across floors', () => {
    const view = sampleTowerView({ regular: 6 }) // 3F commander (idx 0), 2F (idx 1), 1F (idx 2)
    const map = new Map(view.members.map((m) => [m.memberId, m]))
    const plan = buildCollabPlaybackPlan(baseEvent, view.floors, map, blueprintScene.anchors)
    expect(plan).not.toBeNull()
    expect(plan!.route).toEqual({
      kind: 'letter',
      from: {
        x: blueprintScene.anchors.commanderSeat.desk.x,
        y: TOWER_ROOF_HEIGHT + 0 * TOWER_FLOOR_HEIGHT + blueprintScene.anchors.commanderSeat.desk.y
      },
      to: {
        x: blueprintScene.anchors.regularSeats[0].desk.x,
        y:
          TOWER_ROOF_HEIGHT + 2 * TOWER_FLOOR_HEIGHT + blueprintScene.anchors.regularSeats[0].desk.y
      }
    })
    expect(plan!.targetFloor).toBe(1)
    expect(plan!.targetSeat).toBe(0)
    expect(plan!.targetCue).toBe('letter-in')
  })
})

describe('floor expansion and contraction choreography diff', () => {
  it('detects newly expanded floor (5 -> 6 members) and newly seated member', () => {
    const before = sampleTowerView({ regular: 5 })
    const after = sampleTowerView({ regular: 6 })
    const diff = diffTowerFloors(before.floors, after.floors)
    expect(diff.addedRegularFloors).toEqual([2])
    expect(diff.removedRegularFloors).toEqual([])
    expect(diff.newlySeated).toEqual([{ floor: 2, seat: 0, memberId: 'sample-r06' }])
  })

  it('detects floor contraction when upper regular floor empties (6 -> 5 members)', () => {
    const before = sampleTowerView({ regular: 6 })
    const after = sampleTowerView({ regular: 5 })
    const diff = diffTowerFloors(before.floors, after.floors)
    expect(diff.addedRegularFloors).toEqual([])
    expect(diff.removedRegularFloors).toEqual([2])
    expect(diff.newlySeated).toEqual([])
  })
})
