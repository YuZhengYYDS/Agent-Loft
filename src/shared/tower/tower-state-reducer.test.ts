import { describe, expect, it } from 'vitest'
import { planTowerFloors } from './tower-floor-plan'
import { applyTowerIntent, emptyTowerState } from './tower-state-reducer'
import type { TowerIntent, TowerState } from './tower-state-contract'

function makeEnv() {
  let n = 0
  return { now: 1000, newId: () => `m${++n}` }
}

function apply(state: TowerState, intent: TowerIntent, env = makeEnv()) {
  return applyTowerIntent(state, intent, env)
}

function addBots(
  count: number,
  hostId = 'h1'
): { state: TowerState; env: ReturnType<typeof makeEnv> } {
  const env = makeEnv()
  let state = emptyTowerState()
  for (let i = 1; i <= count; i++) {
    state = apply(state, { type: 'add-bot', hostId, botId: `b${i}`, name: `Bot ${i}` }, env).state
  }
  return { state, env }
}

function seatOf(state: TowerState, memberId: string) {
  return state.members.find((m) => m.memberId === memberId)?.seat
}

function floors(state: TowerState): [number, number] {
  const plan = planTowerFloors(state)
  return [plan.regularFloors, plan.commanderFloor]
}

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
    expect(floors(apply(state, { type: 'remove', memberId: 'm11' }, env).state)).toEqual([2, 3])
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
      s = apply(s, { type: 'remove', memberId: id }, env).state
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
    const result = apply(state, { type: 'add-bot', hostId: 'h1', botId: 'new', name: 'N' }, env)
    expect(seatOf(result.state, result.memberId!)).toEqual({ floor: 2, seat: 0 })
    expect(result.addedFloor).toBe(false)
  })

  it('reclaims both top floors when the only member on 3F leaves', () => {
    const { state, env } = withEmptySecondFloor()
    expect(floors(apply(state, { type: 'remove', memberId: 'm11' }, env).state)).toEqual([1, 2])
  })

  it('adds a floor only when every regular seat is full', () => {
    const { state, env } = addBots(10)
    const result = apply(state, { type: 'add-bot', hostId: 'h1', botId: 'x', name: 'X' }, env)
    expect(result.addedFloor).toBe(true)
    expect(seatOf(result.state, result.memberId!)).toEqual({ floor: 3, seat: 0 })
  })
})

describe('returning members', () => {
  it('gets the original employee number and seat back', () => {
    const { state, env } = addBots(4)
    const removed = apply(state, { type: 'remove', memberId: 'm2' }, env).state
    const back = apply(removed, { type: 'add-bot', hostId: 'h1', botId: 'b2', name: 'Bot 2' }, env)
    expect(back.memberId).toBe('m2')
    expect(back.state.members[1].employeeNo).toBe(2)
    expect(back.state.members[1].seat).toEqual({ floor: 1, seat: 2 })
    expect(back.state.nextEmployeeNo).toBe(5)
  })

  it('fills an existing gap when its old floor was reclaimed', () => {
    const { state, env } = addBots(6)
    let s = apply(state, { type: 'remove', memberId: 'm6' }, env).state
    s = apply(s, { type: 'remove', memberId: 'm3' }, env).state
    expect(floors(s)).toEqual([1, 2])
    const back = apply(s, { type: 'add-bot', hostId: 'h1', botId: 'b6', name: 'Bot 6' }, env)
    expect(back.memberId).toBe('m6')
    expect(seatOf(back.state, 'm6')).toEqual({ floor: 1, seat: 3 })
    expect(back.addedFloor).toBe(false)
    expect(floors(back.state)).toEqual([1, 2])
  })

  it('does not move a seated member that is added again', () => {
    const { state, env } = addBots(2)
    const again = apply(state, { type: 'add-bot', hostId: 'h1', botId: 'b1', name: 'Bot 1' }, env)
    expect(again.changed).toBe(false)
    expect(again.state).toBe(state)
  })
})

describe('idempotence', () => {
  it('returns the same state object when an intent is applied twice', () => {
    const env = makeEnv()
    const intent: TowerIntent = { type: 'add-bot', hostId: 'h1', botId: 'b1', name: 'A' }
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
      { type: 'add-bot', hostId: 'h1', botId: 'a', name: 'A' },
      env
    )
    const b = apply(a.state, { type: 'add-bot', hostId: 'h1', botId: 'b', name: 'B' }, env)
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
    expect(sameKey.changed).toBe(false)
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
    expect(second.changed).toBe(false)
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
    const removed = apply(s, { type: 'remove', memberId: s.members[0].memberId }, env).state
    const synced = apply(removed, listing('h1', true, ['a']), env)
    expect(synced.state.members[0].presence).toBe('removed')
    expect(synced.state.members).toHaveLength(2)
    expect(synced.changed).toBe(false)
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
      let s = apply(emptyTowerState(), listing(local, false, ['Fable 5.2']), env).state
      expect(s.members[0].seat).not.toBeNull()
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
      s = apply(s, { type: 'set-commander', memberId: null }, env).state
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
    const result = apply(state, { type: 'remove', memberId: 'm2' }, env)
    expect(result.state.members[1]).toMatchObject({
      presence: 'removed',
      seat: null,
      lastSeat: { floor: 1, seat: 2 }
    })
    expect(apply(result.state, { type: 'remove', memberId: 'm2' }, env).changed).toBe(false)
  })

  it('swaps the old commander into a regular seat', () => {
    const { state, env } = addBots(3)
    let s = apply(state, { type: 'set-commander', memberId: 'm1' }, env).state
    expect(s.commanderMemberId).toBe('m1')
    expect(s.commanderChosenByOwner).toBe(true)
    expect(seatOf(s, 'm1')).toBeNull()
    expect(s.members[0].lastSeat).toEqual({ floor: 1, seat: 0 })
    s = apply(s, { type: 'set-commander', memberId: 'm2' }, env).state
    expect(s.commanderMemberId).toBe('m2')
    expect(seatOf(s, 'm1')).toEqual({ floor: 1, seat: 0 })
  })

  it('clears the commander when the commander is removed', () => {
    const { state, env } = addBots(2)
    let s = apply(state, { type: 'set-commander', memberId: 'm1' }, env).state
    s = apply(s, { type: 'remove', memberId: 'm1' }, env).state
    expect(s.commanderMemberId).toBeNull()
    expect(s.commanderChosenByOwner).toBe(true)
  })
})

describe('errors', () => {
  it('rejects unknown members, taken seats and missing floors without changing state', () => {
    const { state, env } = addBots(2)
    expect(apply(state, { type: 'remove', memberId: 'zz' }, env).error).toBe('unknown-member')
    const taken = apply(
      state,
      { type: 'move-seat', memberId: 'm1', seat: { floor: 1, seat: 2 } },
      env
    )
    expect(taken.error).toBe('seat-taken')
    expect(taken.state).toBe(state)
    expect(
      apply(state, { type: 'move-seat', memberId: 'm1', seat: { floor: 5, seat: 0 } }, env).error
    ).toBe('no-such-seat')
    const moved = apply(
      state,
      { type: 'move-seat', memberId: 'm1', seat: { floor: 1, seat: 1 } },
      env
    )
    expect(moved.state.members[0].seat).toEqual({ floor: 1, seat: 1 })
  })
})

describe('explicit seats never create a floor', () => {
  it('reclaims floor 2 when its only member moves into a free seat on floor 1', () => {
    const { state, env } = addBots(6)
    const freed = apply(state, { type: 'remove', memberId: 'm2' }, env).state
    const moved = apply(
      freed,
      { type: 'move-seat', memberId: 'm6', seat: { floor: 1, seat: 2 } },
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
      { type: 'move-seat', memberId: 'm1', seat: { floor: 3, seat: 0 } },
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
      { type: 'add-bot', hostId: 'h1', botId: 'x', name: 'X', seat: { floor: 2, seat: 0 } },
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
    const removed = apply(first.state, { type: 'remove', memberId: first.memberId! }, env).state
    const back = apply(removed, session('r2', 'New', 'b'), env)
    expect(back.memberId).toBe(first.memberId)
    expect(back.state.members).toHaveLength(1)
    expect(back.state.members[0]).toMatchObject({
      employeeNo: 1,
      presence: 'active',
      requestId: 'r2',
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
    const named = apply(gone, { type: 'set-commander', memberId: 'm2' }, env).state
    expect(named.commanderMemberId).toBe('m2')
    const back = apply(named, local(['Fable 5.2', 'A', 'B']), env).state
    expect(back.commanderMemberId).toBe('m2')
    expect(back.members[0]).toMatchObject({ presence: 'active', seat: { floor: 1, seat: 0 } })
  })
})

describe('review regressions', () => {
  const prof = { name: 'S', avatar: null, avatarColor: null, avatarOutfit: null }
  const sess = (requestId: string, keys: string[]): TowerIntent => ({
    type: 'add-session',
    requestId,
    source: { kind: 'session', hostId: 'h1', worktreeId: 'w', agent: 'codex', sessionKeys: keys },
    profile: prof,
    role: null
  })

  function assertKeysUnique(state: TowerState) {
    const seen = new Set<string>()
    for (const m of state.members) {
      if (m.presence !== 'active' || m.source.kind !== 'session') {
        continue
      }
      for (const key of m.source.sessionKeys) {
        expect(seen.has(key)).toBe(false)
        seen.add(key)
      }
    }
  }

  it('never lets two active members hold the same session key', () => {
    const env = makeEnv()
    const steps: TowerIntent[] = [
      sess('r1', ['k']),
      { type: 'bind-session', memberId: 'm1', sessionKey: 'x' },
      { type: 'remove', memberId: 'm1' },
      sess('r2', ['x']),
      sess('r3', ['k']),
      { type: 'bind-session', memberId: 'm2', sessionKey: 'k' },
      { type: 'bind-session', memberId: 'm1', sessionKey: 'x' },
      sess('r4', ['x', 'k'])
    ]
    let state = emptyTowerState()
    for (const step of steps) {
      state = apply(state, step, env).state
      assertKeysUnique(state)
    }
  })

  it('restores a removed session member without keys another member took', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), sess('r1', ['k']), env).state
    state = apply(state, { type: 'bind-session', memberId: 'm1', sessionKey: 'x' }, env).state
    state = apply(state, { type: 'remove', memberId: 'm1' }, env).state
    state = apply(state, sess('r2', ['y']), env).state
    state = apply(state, { type: 'bind-session', memberId: 'm2', sessionKey: 'x' }, env).state
    expect(state.members[1].memberId).toBe('m2')
    const back = apply(state, sess('r3', ['k']), env)
    expect(back.memberId).toBe('m1')
    const m1 = back.state.members[0]
    expect(m1.presence).toBe('active')
    expect(m1.source.kind === 'session' && m1.source.sessionKeys).toEqual(['k'])
    const m2 = back.state.members[1]
    expect(m2.source.kind === 'session' && m2.source.sessionKeys).toEqual(['y', 'x'])
  })

  it('returns the active holder instead of restoring when the intent key is taken', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), sess('r1', ['k']), env).state
    state = apply(state, { type: 'remove', memberId: 'm1' }, env).state
    state = apply(state, { type: 'bind-session', memberId: 'm1', sessionKey: 'k' }, env).state
    state = apply(state, sess('r2', ['y']), env).state
    state = apply(state, { type: 'bind-session', memberId: 'm2', sessionKey: 'k' }, env).state
    const again = apply(state, sess('r3', ['k']), env)
    expect(again.memberId).toBe('m2')
    expect(again.state.members[0].presence).toBe('removed')
  })

  it('fills the seat of a bot that left in the same sync before admitting newcomers', () => {
    const env = makeEnv()
    const list = (ids: string): TowerIntent => ({
      type: 'sync-bots',
      listing: {
        hostId: 'h1',
        complete: true,
        bots: [...ids].map((id, i) => ({ botId: id, name: id, createdAt: i }))
      }
    })
    let state = apply(emptyTowerState(), list('abcde'), env).state
    state = apply(state, list('bcdef'), env).state
    const f = state.members.find((m) => m.lastKnownName === 'f')!
    expect(f.seat).toEqual({ floor: 1, seat: 0 })
    expect(planTowerFloors(state).regularFloors).toBe(1)
  })

  it('does not move a seated bot when add-bot repeats with another explicit seat', () => {
    const { state, env } = addBots(10)
    const first = apply(
      state,
      { type: 'add-bot', hostId: 'h1', botId: 'x', name: 'X', seat: { floor: 2, seat: 2 } },
      env
    )
    expect(seatOf(first.state, first.memberId!)).toEqual({ floor: 3, seat: 0 })
    const second = apply(
      first.state,
      { type: 'add-bot', hostId: 'h1', botId: 'x', name: 'X', seat: { floor: 2, seat: 2 } },
      env
    )
    expect(second.changed).toBe(false)
    expect(second.state).toBe(first.state)
    expect(second.memberId).toBe(first.memberId)
    const free = apply(
      addBots(3).state,
      { type: 'add-bot', hostId: 'h1', botId: 'b1', name: 'Bot 1', seat: { floor: 1, seat: 1 } },
      env
    )
    expect(free.changed).toBe(false)
    expect(free.memberId).toBe('m1')
  })

  it('leaves the state untouched when any intent type is applied twice', () => {
    const env = makeEnv()
    const steps: TowerIntent[] = [
      {
        type: 'sync-bots',
        listing: {
          hostId: 'local',
          complete: true,
          bots: [{ botId: 'a', name: 'A', createdAt: 1 }]
        }
      },
      { type: 'add-bot', hostId: 'h1', botId: 'b', name: 'B', seat: { floor: 1, seat: 3 } },
      sess('r1', ['k']),
      { type: 'set-role', memberId: 'm1', role: 'lead' },
      { type: 'set-profile', memberId: 'm3', profile: { name: 'Z' } },
      { type: 'move-seat', memberId: 'm2', seat: { floor: 1, seat: 1 } },
      { type: 'bind-session', memberId: 'm3', sessionKey: 'k2' },
      { type: 'unbind-session', memberId: 'm3', sessionKey: 'k' },
      { type: 'set-commander', memberId: 'm1' },
      { type: 'remove', memberId: 'm2' }
    ]
    let state = emptyTowerState()
    for (const step of steps) {
      const first = apply(state, step, env)
      expect(first.changed).toBe(true)
      const second = apply(first.state, step, env)
      expect(second.changed).toBe(false)
      expect(second.state).toBe(first.state)
      state = first.state
    }
  })

  it('binds the default commander in a batch that also retires a bot, like two separate syncs', () => {
    const env = makeEnv()
    const list = (names: string[]): TowerIntent => ({
      type: 'sync-bots',
      listing: {
        hostId: 'local',
        complete: true,
        bots: names.map((n, i) => ({ botId: `b-${n}`, name: n, createdAt: i }))
      }
    })
    let state = apply(emptyTowerState(), list(['a', 'b', 'c', 'd', 'e']), env).state
    state = apply(state, list(['b', 'c', 'd', 'e', 'Fable 5.2']), env).state
    expect(state.commanderMemberId).toBe('m6')
    expect(state.members[5].seat).toBeNull()
    expect(planTowerFloors(state).regularFloors).toBe(1)
    expect(state.members.slice(1, 5).map((m) => m.seat)).toEqual([
      { floor: 1, seat: 2 },
      { floor: 1, seat: 3 },
      { floor: 1, seat: 4 },
      { floor: 1, seat: 1 }
    ])
  })

  const localList = (complete: boolean, bots: [string, number][]): TowerIntent => ({
    type: 'sync-bots',
    listing: {
      hostId: 'local',
      complete,
      bots: bots.map(([name, createdAt]) => ({ botId: `b-${name}`, name, createdAt }))
    }
  })

  it('releases the promoted commander seat before admitting newcomers', () => {
    const env = makeEnv()
    let state = apply(
      emptyTowerState(),
      localList(false, [
        ['a', 1],
        ['b', 2],
        ['c', 3],
        ['d', 4],
        ['Fable 5.2', 6]
      ]),
      env
    ).state
    expect(state.members[4].seat).toEqual({ floor: 1, seat: 1 })
    state = apply(
      state,
      localList(true, [
        ['a', 1],
        ['b', 2],
        ['c', 3],
        ['d', 4],
        ['e', 5],
        ['Fable 5.2', 6]
      ]),
      env
    ).state
    expect(state.commanderMemberId).toBe('m5')
    expect(state.members[4].seat).toBeNull()
    expect(state.members[5].lastKnownName).toBe('e')
    expect(state.members[5].seat).toEqual({ floor: 1, seat: 1 })
    expect(planTowerFloors(state).regularFloors).toBe(1)
  })

  it('does not promote one of two namesakes after the other is removed from the office', () => {
    const env = makeEnv()
    const listing = localList(true, [
      ['Fable 5.2', 1],
      ['fable 5.2', 2]
    ])
    let state = apply(emptyTowerState(), listing, env).state
    expect(state.commanderMemberId).toBeNull()
    state = apply(state, { type: 'remove', memberId: 'm1' }, env).state
    state = apply(state, listing, env).state
    expect(state.commanderMemberId).toBeNull()
    expect(state.members[1].seat).not.toBeNull()
  })

  describe('addedFloor', () => {
    it('is false when the commander swap keeps the floor count', () => {
      const env = makeEnv()
      let state = apply(
        emptyTowerState(),
        localList(true, [
          ['Fable 5.2', 0],
          ['a', 1],
          ['b', 2],
          ['c', 3],
          ['d', 4],
          ['e', 5],
          ['f', 6]
        ]),
        env
      ).state
      expect(floors(state)).toEqual([2, 3])
      const swap = apply(state, { type: 'set-commander', memberId: 'm7' }, env)
      expect(swap.changed).toBe(true)
      expect(swap.addedFloor).toBe(false)
      expect(swap.state.members[0].seat).toEqual({ floor: 2, seat: 0 })
      expect(floors(swap.state)).toEqual([2, 3])
    })

    it('is true for a real expansion and false when a floor is reclaimed', () => {
      const { state, env } = addBots(5)
      const grown = apply(state, { type: 'add-bot', hostId: 'h1', botId: 'x', name: 'X' }, env)
      expect(grown.addedFloor).toBe(true)
      expect(
        apply(grown.state, { type: 'remove', memberId: grown.memberId! }, env).addedFloor
      ).toBe(false)
    })
  })
})
