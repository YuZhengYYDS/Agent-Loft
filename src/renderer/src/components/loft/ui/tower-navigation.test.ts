import { describe, expect, it } from 'vitest'
import { sampleTowerView } from '../tower-sample-view'
import {
  collectEmptySeats,
  findNextMemberByStatus,
  nextSeatForArrowKey,
  nextSeatForPageKey,
  parseSeatTargetKey,
  seatTargetKey
} from './tower-navigation'
import { duplicateMemberNameSet, filterTowerMembers } from './tower-presentation'

describe('tower keyboard grid navigation across arbitrary team sizes', () => {
  it.each([0, 3, 4, 5, 6, 11, 101])(
    'traverses every floor and all 5 regular seats without 3-seat assumptions (%i regular members)',
    (regular) => {
      const view = sampleTowerView({ regular })
      const regularFloors = Math.max(1, Math.ceil(regular / 5))
      expect(view.floors).toHaveLength(regularFloors + 1)

      // Start at commander seat and step down onto the highest regular floor
      const start = parseSeatTargetKey('commander', view.floors)
      expect(start).toEqual({ kind: 'commander', floor: regularFloors + 1 })

      const ontoTopRegular = nextSeatForArrowKey(view.floors, start!, 'ArrowDown')
      expect(ontoTopRegular).toEqual({ kind: 'regular', floor: regularFloors, seat: 1 })

      // Back row spans seats 0 -> 1 -> 2, never truncated to 3 total seats
      const back0 = nextSeatForArrowKey(view.floors, ontoTopRegular!, 'ArrowLeft')
      const back2 = nextSeatForArrowKey(view.floors, ontoTopRegular!, 'ArrowRight')
      expect(back0).toEqual({ kind: 'regular', floor: regularFloors, seat: 0 })
      expect(back2).toEqual({ kind: 'regular', floor: regularFloors, seat: 2 })

      // Front row spans seats 3 <-> 4
      const front3 = nextSeatForArrowKey(view.floors, back0!, 'ArrowDown')
      const front4 = nextSeatForArrowKey(view.floors, front3!, 'ArrowRight')
      expect(front3).toEqual({ kind: 'regular', floor: regularFloors, seat: 3 })
      expect(front4).toEqual({ kind: 'regular', floor: regularFloors, seat: 4 })

      // PageDown traverses all the way from commander floor down to 1F and PageUp returns to commander
      let cursor = start!
      const visitedFloors: number[] = [cursor.floor]
      for (let i = 0; i < regularFloors; i++) {
        cursor = nextSeatForPageKey(view.floors, cursor, 'PageDown')!
        visitedFloors.push(cursor.floor)
      }
      expect(visitedFloors[0]).toBe(regularFloors + 1)
      expect(visitedFloors.at(-1)).toBe(1)

      for (let i = 0; i < regularFloors; i++) {
        cursor = nextSeatForPageKey(view.floors, cursor, 'PageUp')!
      }
      expect(seatTargetKey(cursor)).toBe('commander')
    }
  )

  it('collectEmptySeats returns only empty seats on currently existing floors', () => {
    const view4 = sampleTowerView({ regular: 4 })
    expect(collectEmptySeats(view4.floors)).toEqual([{ floor: 1, seat: 1 }])

    const view5 = sampleTowerView({ regular: 5 })
    expect(collectEmptySeats(view5.floors)).toEqual([])

    const view6 = sampleTowerView({ regular: 6 })
    expect(collectEmptySeats(view6.floors)).toEqual([
      { floor: 2, seat: 1 },
      { floor: 2, seat: 2 },
      { floor: 2, seat: 3 },
      { floor: 2, seat: 4 }
    ])
  })
})

describe('status cycling and search disambiguation', () => {
  it('cycles through all needs-input and failed members and returns null when none match', () => {
    const view = sampleTowerView({
      regular: 11,
      statuses: {
        'sample-r01': 'needs-input',
        'sample-r04': 'needs-input',
        'sample-r02': 'failed',
        'sample-r03': 'failed'
      }
    })
    const firstAsk = findNextMemberByStatus(view.members, 'needs-input', null)
    expect(firstAsk?.memberId).toBe('sample-r01')
    const secondAsk = findNextMemberByStatus(view.members, 'needs-input', firstAsk!.memberId)
    expect(secondAsk?.memberId).toBe('sample-r04')
    const wrappedAsk = findNextMemberByStatus(view.members, 'needs-input', secondAsk!.memberId)
    expect(wrappedAsk?.memberId).toBe('sample-r01')

    const firstFail = findNextMemberByStatus(view.members, 'failed', null)
    expect(firstFail?.memberId).toBe('sample-r02')
    const secondFail = findNextMemberByStatus(view.members, 'failed', firstFail!.memberId)
    expect(secondFail?.memberId).toBe('sample-r03')

    const cleanView = sampleTowerView({
      regular: 2,
      statuses: { 'sample-c': 'running', 'sample-r01': 'idle', 'sample-r02': 'idle' }
    })
    expect(findNextMemberByStatus(cleanView.members, 'failed', null)).toBeNull()
  })

  it('searches by name, employeeNo, role, specialty, and flags duplicate names', () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const dup = { ...view.members[1], memberId: 'dup-helium', employeeNo: 'AL-0099' }
    const members = [...view.members, dup]

    expect(filterTowerMembers(members, 'AL-0099').map((m) => m.memberId)).toEqual(['dup-helium'])
    expect(filterTowerMembers(members, 'Independent QA').map((m) => m.memberId)).toEqual([
      'sample-r04'
    ])
    expect(filterTowerMembers(members, 'Chief Orchestrator').map((m) => m.memberId)).toEqual([
      'sample-c'
    ])
    expect(duplicateMemberNameSet(members).has('helium')).toBe(true)
    expect(duplicateMemberNameSet(members).has('opus5.5')).toBe(false)
  })
})
