import { describe, expect, it } from 'vitest'
import { planTowerFloors } from './tower-floor-plan'
import { emptyTowerState } from './tower-state-reducer'
import type { TowerIntent } from './tower-state-contract'

import { apply, addBots, floors, makeEnv, nextReadAt, seatOf } from './tower-reducer-test-helpers'

describe('floor growth', () => {
  it('sizes the building by how many members sit', () => {
    const expected: [number, [number, number]][] = [
      [0, [1, 2]],
      [3, [1, 2]],
      [4, [1, 2]],
      [5, [1, 2]],
      [6, [2, 3]],
      [10, [2, 3]],
      [11, [3, 4]]
    ]
    for (const [count, result] of expected) {
      expect(floors(addBots(count).state)).toEqual(result)
    }
  })

  it('drops the top floor when the eleventh member is removed', () => {
    const { state, env } = addBots(11)
    expect(
      floors(apply(state, { type: 'remove', requestId: 'q2', memberId: 'm11' }, env).state)
    ).toEqual([2, 3])
  })

  it('seats four people at 0, 2, 3, 4', () => {
    const { state } = addBots(4)
    expect(state.members.map((m) => m.seat)).toEqual([
      { floor: 1, seat: 0 },
      { floor: 1, seat: 2 },
      { floor: 1, seat: 3 },
      { floor: 1, seat: 4 }
    ])
  })

  it('gives the fifth person seat 1', () => {
    expect(addBots(5).state.members[4].seat).toEqual({ floor: 1, seat: 1 })
  })
})

describe('gaps', () => {
  function withEmptySecondFloor() {
    const { state, env } = addBots(11)
    let s = state
    for (const id of ['m6', 'm7', 'm8', 'm9', 'm10']) {
      s = apply(s, { type: 'remove', requestId: `rm-${id}`, memberId: id }, env).state
    }
    return { state: s, env }
  }

  it('keeps an empty middle floor and does not move anyone', () => {
    const { state } = withEmptySecondFloor()
    expect(floors(state)).toEqual([3, 4])
    expect(seatOf(state, 'm11')).toEqual({ floor: 3, seat: 0 })
    expect(seatOf(state, 'm5')).toEqual({ floor: 1, seat: 1 })
  })

  it('fills the gap with the next new member', () => {
    const { state, env } = withEmptySecondFloor()
    const result = apply(
      state,
      { type: 'add-bot', requestId: 'q4', hostId: 'h1', botId: 'new', name: 'N' },
      env
    )
    expect(seatOf(result.state, result.memberId!)).toEqual({ floor: 2, seat: 0 })
    expect(result.addedFloor).toBe(false)
  })

  it('reclaims both top floors when the only member on 3F leaves', () => {
    const { state, env } = withEmptySecondFloor()
    expect(
      floors(apply(state, { type: 'remove', requestId: 'q5', memberId: 'm11' }, env).state)
    ).toEqual([1, 2])
  })

  it('adds a floor only when every regular seat is full', () => {
    const { state, env } = addBots(10)
    const result = apply(
      state,
      { type: 'add-bot', requestId: 'q6', hostId: 'h1', botId: 'x', name: 'X' },
      env
    )
    expect(result.addedFloor).toBe(true)
    expect(seatOf(result.state, result.memberId!)).toEqual({ floor: 3, seat: 0 })
  })
})

describe('returning members', () => {
  it('gets the original employee number and seat back', () => {
    const { state, env } = addBots(4)
    const removed = apply(state, { type: 'remove', requestId: 'q7', memberId: 'm2' }, env).state
    const back = apply(
      removed,
      { type: 'add-bot', requestId: 'q8', hostId: 'h1', botId: 'b2', name: 'Bot 2' },
      env
    )
    expect(back.memberId).toBe('m2')
    expect(back.state.members[1].employeeNo).toBe(2)
    expect(back.state.members[1].seat).toEqual({ floor: 1, seat: 2 })
    expect(back.state.nextEmployeeNo).toBe(5)
  })

  it('fills an existing gap when its old floor was reclaimed', () => {
    const { state, env } = addBots(6)
    let s = apply(state, { type: 'remove', requestId: 'q9', memberId: 'm6' }, env).state
    s = apply(s, { type: 'remove', requestId: 'q10', memberId: 'm3' }, env).state
    expect(floors(s)).toEqual([1, 2])
    const back = apply(
      s,
      { type: 'add-bot', requestId: 'q11', hostId: 'h1', botId: 'b6', name: 'Bot 6' },
      env
    )
    expect(back.memberId).toBe('m6')
    expect(seatOf(back.state, 'm6')).toEqual({ floor: 1, seat: 3 })
    expect(back.addedFloor).toBe(false)
    expect(floors(back.state)).toEqual([1, 2])
  })

  it('does not move a seated member that is added again', () => {
    const { state, env } = addBots(2)
    const again = apply(
      state,
      { type: 'add-bot', requestId: 'q12', hostId: 'h1', botId: 'b1', name: 'Bot 1' },
      env
    )
    expect(again.memberId).toBe('m1')
    expect(again.state.members).toEqual(state.members)
    expect(again.state.nextEmployeeNo).toBe(3)
  })
})

describe('idempotence', () => {
  it('returns the same state object when an intent is applied twice', () => {
    const env = makeEnv()
    const intent: TowerIntent = {
      type: 'add-bot',
      requestId: 'q13',
      hostId: 'h1',
      botId: 'b1',
      name: 'A'
    }
    const first = apply(emptyTowerState(), intent, env)
    const second = apply(first.state, intent, env)
    expect(first.changed).toBe(true)
    expect(first.state.revision).toBe(1)
    expect(second.changed).toBe(false)
    expect(second.state).toBe(first.state)
    expect(second.memberId).toBe(first.memberId)
  })

  it('gives two different add intents different numbers and seats', () => {
    const env = makeEnv()
    const a = apply(
      emptyTowerState(),
      { type: 'add-bot', requestId: 'q14', hostId: 'h1', botId: 'a', name: 'A' },
      env
    )
    const b = apply(
      a.state,
      { type: 'add-bot', requestId: 'q15', hostId: 'h1', botId: 'b', name: 'B' },
      env
    )
    expect(b.state.members.map((m) => m.employeeNo)).toEqual([1, 2])
    expect(b.state.members.map((m) => m.seat)).toEqual([
      { floor: 1, seat: 0 },
      { floor: 1, seat: 2 }
    ])
  })

  it('returns the same member for a repeated session request or a bound session key', () => {
    const env = makeEnv()
    const intent: TowerIntent = {
      type: 'add-session',
      requestId: 'r1',
      source: {
        kind: 'session',
        hostId: 'h1',
        worktreeId: 'w',
        agent: 'codex',
        sessionKeys: ['k1']
      },
      profile: { name: 'S', avatar: null, avatarColor: null, avatarOutfit: null },
      role: null
    }
    const first = apply(emptyTowerState(), intent, env)
    const sameRequest = apply(first.state, intent, env)
    const sameKey = apply(first.state, { ...intent, requestId: 'r2' }, env)
    expect(sameRequest.changed).toBe(false)
    expect(sameRequest.memberId).toBe(first.memberId)
    expect(sameKey.memberId).toBe(first.memberId)
    expect(sameKey.state.members).toHaveLength(1)
  })
})

describe('sync-bots', () => {
  const listing = (hostId: string, complete: boolean, names: string[]): TowerIntent => ({
    type: 'sync-bots',
    listing: {
      hostId,
      complete,
      readAt: nextReadAt(),
      bots: names.map((name, i) => ({ botId: `b-${name}`, name, createdAt: 10 - i }))
    }
  })

  it('admits unseen bots in createdAt order', () => {
    const result = apply(emptyTowerState(), listing('h1', true, ['first', 'second']))
    expect(result.state.members.map((m) => m.lastKnownName)).toEqual(['second', 'first'])
  })

  it('never retires anyone from an incomplete listing', () => {
    const first = apply(emptyTowerState(), listing('h1', true, ['a', 'b']))
    const second = apply(first.state, listing('h1', false, ['a']))
    expect(second.state.members.map((m) => m.presence)).toEqual(['active', 'active'])
    expect(second.state.members).toEqual(first.state.members)
  })

  it('retires a missing bot from a complete listing and restores it with the same identity', () => {
    const env = makeEnv()
    const first = apply(emptyTowerState(), listing('h1', true, ['a', 'b']), env)
    const gone = apply(first.state, listing('h1', true, ['a']), env)
    const retired = gone.state.members.find((m) => m.lastKnownName === 'b')!
    expect(retired.presence).toBe('retired')
    expect(retired.seat).toBeNull()
    expect(retired.lastSeat).not.toBeNull()
    const back = apply(gone.state, listing('h1', true, ['a', 'b']), env)
    const restored = back.state.members.find((m) => m.lastKnownName === 'b')!
    expect(restored.memberId).toBe(retired.memberId)
    expect(restored.employeeNo).toBe(retired.employeeNo)
    expect(restored.presence).toBe('active')
    expect(back.state.members).toHaveLength(2)
  })

  it('leaves other hosts alone and never re-adds a removed member', () => {
    const env = makeEnv()
    let s = apply(emptyTowerState(), listing('h1', true, ['a']), env).state
    s = apply(s, listing('h2', true, ['c']), env).state
    s = apply(s, listing('h2', true, []), env).state
    expect(s.members.map((m) => m.presence)).toEqual(['active', 'retired'])
    const removed = apply(
      s,
      { type: 'remove', requestId: 'q16', memberId: s.members[0].memberId },
      env
    ).state
    const synced = apply(removed, listing('h1', true, ['a']), env)
    expect(synced.state.members[0].presence).toBe('removed')
    expect(synced.state.members).toHaveLength(2)
  })

  describe('default commander', () => {
    const local = 'local'
    it('binds the only matching local bot and keeps it off the floors', () => {
      const result = apply(emptyTowerState(), listing(local, true, ['Alice', 'FABLE 5.2', 'Bob']))
      const fable = result.state.members.find((m) => m.lastKnownName === 'FABLE 5.2')!
      expect(result.state.commanderMemberId).toBe(fable.memberId)
      expect(fable.seat).toBeNull()
      expect(result.state.commanderChosenByOwner).toBe(false)
      expect(planTowerFloors(result.state).floors[0].seats.filter(Boolean)).toHaveLength(2)
    })

    it('leaves the post empty with zero or two matches', () => {
      expect(
        apply(emptyTowerState(), listing(local, true, ['Alice'])).state.commanderMemberId
      ).toBeNull()
      expect(
        apply(emptyTowerState(), listing(local, true, ['Fable 5.2', 'fable-5.2'])).state
          .commanderMemberId
      ).toBeNull()
    })

    it('ignores incomplete listings and other hosts', () => {
      expect(
        apply(emptyTowerState(), listing(local, false, ['Fable 5.2'])).state.commanderMemberId
      ).toBeNull()
      expect(
        apply(emptyTowerState(), listing('h2', true, ['Fable 5.2'])).state.commanderMemberId
      ).toBeNull()
    })

    it('binds an already seated bot once its listing completes, then keeps it through a rename', () => {
      const env = makeEnv()
      let s = apply(
        emptyTowerState(),
        {
          type: 'add-bot',
          requestId: 'q-seat',
          hostId: local,
          botId: 'b-Fable 5.2',
          name: 'Fable 5.2'
        },
        env
      ).state
      expect(s.members[0].seat).toEqual({ floor: 1, seat: 0 })
      s = apply(s, listing(local, true, ['Fable 5.2']), env).state
      expect(s.commanderMemberId).toBe(s.members[0].memberId)
      expect(s.members[0].seat).toBeNull()
      const renamed = apply(
        s,
        {
          type: 'sync-bots',
          listing: {
            hostId: local,
            complete: true,
            readAt: nextReadAt(),
            bots: [{ botId: 'b-Fable 5.2', name: 'Other', createdAt: 1 }]
          }
        },
        env
      )
      expect(renamed.state.commanderMemberId).toBe(s.members[0].memberId)
    })

    it('never auto-binds again after the owner chose or cleared', () => {
      const env = makeEnv()
      let s = apply(emptyTowerState(), listing(local, true, ['Fable 5.2']), env).state
      s = apply(s, { type: 'set-commander', requestId: 'q17', memberId: null }, env).state
      expect(s.commanderMemberId).toBeNull()
      expect(s.commanderChosenByOwner).toBe(true)
      const again = apply(s, listing(local, true, ['Fable 5.2']), env)
      expect(again.state.commanderMemberId).toBeNull()
    })
  })
})

describe('remove and set-commander', () => {
  it('records the last seat and frees it', () => {
    const { state, env } = addBots(3)
    const removeM2: TowerIntent = { type: 'remove', requestId: 'q18', memberId: 'm2' }
    const result = apply(state, removeM2, env)
    expect(result.state.members[1]).toMatchObject({
      presence: 'removed',
      seat: null,
      lastSeat: { floor: 1, seat: 2 }
    })
    expect(apply(result.state, removeM2, env).changed).toBe(false)
  })

  it('swaps the old commander into a regular seat', () => {
    const { state, env } = addBots(3)
    let s = apply(state, { type: 'set-commander', requestId: 'q20', memberId: 'm1' }, env).state
    expect(s.commanderMemberId).toBe('m1')
    expect(s.commanderChosenByOwner).toBe(true)
    expect(seatOf(s, 'm1')).toBeNull()
    expect(s.members[0].lastSeat).toEqual({ floor: 1, seat: 0 })
    s = apply(s, { type: 'set-commander', requestId: 'q21', memberId: 'm2' }, env).state
    expect(s.commanderMemberId).toBe('m2')
    expect(seatOf(s, 'm1')).toEqual({ floor: 1, seat: 0 })
  })

  it('clears the commander when the commander is removed', () => {
    const { state, env } = addBots(2)
    let s = apply(state, { type: 'set-commander', requestId: 'q22', memberId: 'm1' }, env).state
    s = apply(s, { type: 'remove', requestId: 'q23', memberId: 'm1' }, env).state
    expect(s.commanderMemberId).toBeNull()
    expect(s.commanderChosenByOwner).toBe(true)
  })
})

describe('errors', () => {
  it('rejects unknown members, taken seats and missing floors without changing state', () => {
    const { state, env } = addBots(2)
    expect(apply(state, { type: 'remove', requestId: 'q24', memberId: 'zz' }, env).error).toBe(
      'unknown-member'
    )
    const taken = apply(
      state,
      { type: 'move-seat', requestId: 'q25', memberId: 'm1', seat: { floor: 1, seat: 2 } },
      env
    )
    expect(taken.error).toBe('seat-taken')
    expect(taken.state).toBe(state)
    expect(
      apply(
        state,
        { type: 'move-seat', requestId: 'q26', memberId: 'm1', seat: { floor: 5, seat: 0 } },
        env
      ).error
    ).toBe('no-such-seat')
    const moved = apply(
      state,
      { type: 'move-seat', requestId: 'q27', memberId: 'm1', seat: { floor: 1, seat: 1 } },
      env
    )
    expect(moved.state.members[0].seat).toEqual({ floor: 1, seat: 1 })
  })
})

describe('explicit seats never create a floor', () => {
  it('reclaims floor 2 when its only member moves into a free seat on floor 1', () => {
    const { state, env } = addBots(6)
    const freed = apply(state, { type: 'remove', requestId: 'q28', memberId: 'm2' }, env).state
    const moved = apply(
      freed,
      { type: 'move-seat', requestId: 'q29', memberId: 'm6', seat: { floor: 1, seat: 2 } },
      env
    )
    expect(moved.state.members[5].seat).toEqual({ floor: 1, seat: 2 })
    expect(floors(moved.state)).toEqual([1, 2])
    expect(moved.addedFloor).toBe(false)
  })

  it('rejects move-seat to the floor above the building', () => {
    const { state, env } = addBots(6)
    const result = apply(
      state,
      { type: 'move-seat', requestId: 'q30', memberId: 'm1', seat: { floor: 3, seat: 0 } },
      env
    )
    expect(result.error).toBe('no-such-seat')
    expect(result.changed).toBe(false)
    expect(result.state).toBe(state)
  })

  it('seats an add-bot with an explicit seat above the building on a free existing seat', () => {
    const { state, env } = addBots(3)
    const result = apply(
      state,
      {
        type: 'add-bot',
        requestId: 'q31',
        hostId: 'h1',
        botId: 'x',
        name: 'X',
        seat: { floor: 2, seat: 0 }
      },
      env
    )
    expect(seatOf(result.state, result.memberId!)).toEqual({ floor: 1, seat: 4 })
    expect(result.addedFloor).toBe(false)
    expect(floors(result.state)).toEqual([1, 2])
  })
})

describe('session re-entry', () => {
  const profile = { name: 'S', avatar: null, avatarColor: null, avatarOutfit: null }
  const session = (requestId: string, name: string, role: string | null): TowerIntent => ({
    type: 'add-session',
    requestId,
    source: { kind: 'session', hostId: 'h1', worktreeId: 'w', agent: 'codex', sessionKeys: ['k1'] },
    profile: { ...profile, name },
    role
  })

  it('restores the removed member with its employee number and takes the new profile', () => {
    const env = makeEnv()
    const first = apply(emptyTowerState(), session('r1', 'Old', 'a'), env)
    const removed = apply(
      first.state,
      { type: 'remove', requestId: 'q32', memberId: first.memberId! },
      env
    ).state
    const back = apply(removed, session('r2', 'New', 'b'), env)
    expect(back.memberId).toBe(first.memberId)
    expect(back.state.members).toHaveLength(1)
    expect(back.state.members[0]).toMatchObject({
      employeeNo: 1,
      presence: 'active',
      roleOverride: 'b',
      lastKnownName: 'New',
      seat: { floor: 1, seat: 0 }
    })
    expect(back.state.members[0].profile?.name).toBe('New')
    expect(back.state.nextEmployeeNo).toBe(2)
  })
})

describe('retired commander', () => {
  const local = (names: string[], complete = true): TowerIntent => ({
    type: 'sync-bots',
    listing: {
      hostId: 'local',
      complete,
      readAt: nextReadAt(),
      bots: names.map((n, i) => ({ botId: `b-${n}`, name: n, createdAt: i }))
    }
  })

  function withCommander() {
    const env = makeEnv()
    const state = apply(emptyTowerState(), local(['Fable 5.2', 'A', 'B']), env).state
    return { state, env }
  }

  it('keeps the plan and regular members still while the commander is retired', () => {
    const { state, env } = withCommander()
    const before = planTowerFloors(state)
    const gone = apply(state, local(['A', 'B']), env).state
    expect(gone.commanderMemberId).toBe('m1')
    expect(gone.members[0].presence).toBe('retired')
    expect(planTowerFloors(gone)).toEqual(before)
    expect(gone.members.slice(1).map((m) => m.seat)).toEqual(
      state.members.slice(1).map((m) => m.seat)
    )
  })

  it('is the commander again, without a seat, when the bot reappears', () => {
    const { state, env } = withCommander()
    const gone = apply(state, local(['A', 'B']), env).state
    const back = apply(gone, local(['Fable 5.2', 'A', 'B']), env).state
    expect(back.commanderMemberId).toBe('m1')
    expect(back.members[0]).toMatchObject({ presence: 'active', seat: null })
  })

  it('returns as an ordinary member when another commander was named meanwhile', () => {
    const { state, env } = withCommander()
    const gone = apply(state, local(['A', 'B']), env).state
    const named = apply(
      gone,
      { type: 'set-commander', requestId: 'q33', memberId: 'm2' },
      env
    ).state
    expect(named.commanderMemberId).toBe('m2')
    const back = apply(named, local(['Fable 5.2', 'A', 'B']), env).state
    expect(back.commanderMemberId).toBe('m2')
    expect(back.members[0]).toMatchObject({ presence: 'active', seat: { floor: 1, seat: 0 } })
  })
})

describe('commanderSince', () => {
  const at = (now: number) => ({ now, newId: () => 'unused' })

  const listing = (names: string[]): TowerIntent => ({
    type: 'sync-bots',
    listing: {
      hostId: 'local',
      complete: true,
      readAt: nextReadAt(),
      bots: names.map((name, i) => ({ botId: `b-${name}`, name, createdAt: i }))
    }
  })

  it('starts when the default commander is bound', () => {
    let minted = 0
    const newId = () => `m${++minted}`
    const state = apply(emptyTowerState(), listing(['Fable 5.2']), { now: 4200, newId }).state
    expect([state.commanderMemberId, state.commanderSince]).toEqual(['m1', 4200])
    // A later listing that changes nothing about the post leaves the term alone.
    const later = apply(state, listing(['Fable 5.2', 'Bob']), { now: 9000, newId }).state
    expect([later.members.length, later.commanderSince]).toEqual([2, 4200])
  })

  it('starts at set-commander, restarts at a change, and ends when the post is cleared', () => {
    const { state } = addBots(3)
    expect(state.commanderSince).toBeNull()
    let s = apply(state, { type: 'set-commander', requestId: 'c1', memberId: 'm1' }, at(2000)).state
    expect(s.commanderSince).toBe(2000)
    s = apply(s, { type: 'set-commander', requestId: 'c2', memberId: 'm1' }, at(2500)).state
    expect(s.commanderSince).toBe(2000)
    s = apply(s, { type: 'set-role', requestId: 'c3', memberId: 'm2', role: 'QA' }, at(2600)).state
    expect(s.commanderSince).toBe(2000)
    s = apply(s, { type: 'set-commander', requestId: 'c4', memberId: 'm2' }, at(3000)).state
    expect([s.commanderMemberId, s.commanderSince]).toEqual(['m2', 3000])
    s = apply(s, { type: 'set-commander', requestId: 'c5', memberId: null }, at(4000)).state
    expect([s.commanderMemberId, s.commanderSince]).toEqual([null, null])
  })

  it('ends when the commander is removed from the office', () => {
    const { state } = addBots(2)
    let s = apply(state, { type: 'set-commander', requestId: 'c1', memberId: 'm1' }, at(2000)).state
    s = apply(s, { type: 'remove', requestId: 'c2', memberId: 'm2' }, at(2100)).state
    expect(s.commanderSince).toBe(2000)
    s = apply(s, { type: 'remove', requestId: 'c3', memberId: 'm1' }, at(2200)).state
    expect([s.commanderMemberId, s.commanderSince]).toEqual([null, null])
  })

  it('starts a term never recorded when the owner names the same commander again', () => {
    const { state } = addBots(2)
    const bound = apply(
      state,
      { type: 'set-commander', requestId: 'c1', memberId: 'm1' },
      at(2000)
    ).state
    const unrecorded = { ...bound, commanderSince: null }
    const other = apply(
      unrecorded,
      { type: 'set-role', requestId: 'c2', memberId: 'm1', role: 'Lead' },
      at(5000)
    ).state
    expect(other.commanderSince).toBeNull()
    const named = apply(
      other,
      { type: 'set-commander', requestId: 'c3', memberId: 'm1' },
      at(6000)
    ).state
    expect([named.commanderMemberId, named.commanderSince]).toEqual(['m1', 6000])
  })
})
