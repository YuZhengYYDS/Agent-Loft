import { describe, expect, it } from 'vitest'
import { planTowerFloors } from './tower-floor-plan'
import { apply, addBots, floors, makeEnv, nextReadAt, seatOf } from './tower-reducer-test-helpers'
import { emptyTowerState } from './tower-state-reducer'
import type { TowerIntent, TowerState } from './tower-state-contract'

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
      { type: 'bind-session', requestId: 'q34', memberId: 'm1', sessionKey: 'x' },
      { type: 'remove', requestId: 'q35', memberId: 'm1' },
      sess('r2', ['x']),
      sess('r3', ['k']),
      { type: 'bind-session', requestId: 'q36', memberId: 'm2', sessionKey: 'k' },
      { type: 'bind-session', requestId: 'q37', memberId: 'm1', sessionKey: 'x' },
      sess('r4', ['x'])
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
    state = apply(
      state,
      { type: 'bind-session', requestId: 'q38', memberId: 'm1', sessionKey: 'x' },
      env
    ).state
    state = apply(state, { type: 'remove', requestId: 'q39', memberId: 'm1' }, env).state
    state = apply(state, sess('r2', ['y']), env).state
    state = apply(
      state,
      { type: 'bind-session', requestId: 'q40', memberId: 'm2', sessionKey: 'x' },
      env
    ).state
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
    state = apply(state, { type: 'remove', requestId: 'q41', memberId: 'm1' }, env).state
    state = apply(
      state,
      { type: 'bind-session', requestId: 'q42', memberId: 'm1', sessionKey: 'k' },
      env
    ).state
    state = apply(state, sess('r2', ['y']), env).state
    state = apply(
      state,
      { type: 'bind-session', requestId: 'q43', memberId: 'm2', sessionKey: 'k' },
      env
    ).state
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
        readAt: nextReadAt(),
        bots: [...ids].map((id, i) => ({ botId: id, name: id, createdAt: i }))
      }
    })
    let state = apply(emptyTowerState(), list('abcde'), env).state
    state = apply(state, list('bcdef'), env).state
    const f = state.members.find((m) => m.lastKnownName === 'f')!
    expect(f.seat).toEqual({ floor: 1, seat: 0 })
    expect(planTowerFloors(state).regularFloors).toBe(1)
  })

  it('never moves a seated bot on add-bot, and a replay changes nothing', () => {
    const { state, env } = addBots(10)
    const add: TowerIntent = {
      type: 'add-bot',
      requestId: 'q44',
      hostId: 'h1',
      botId: 'x',
      name: 'X',
      seat: { floor: 2, seat: 2 }
    }
    const first = apply(state, add, env)
    expect(seatOf(first.state, first.memberId!)).toEqual({ floor: 3, seat: 0 })
    const replay = apply(first.state, add, env)
    expect(replay.changed).toBe(false)
    expect(replay.state).toBe(first.state)
    expect(replay.memberId).toBe(first.memberId)
    const other = apply(first.state, { ...add, requestId: 'q45', seat: { floor: 3, seat: 3 } }, env)
    expect(other.memberId).toBe(first.memberId)
    expect(seatOf(other.state, first.memberId!)).toEqual({ floor: 3, seat: 0 })
  })

  it('keeps a removal standing when an older add-session request is replayed', () => {
    const env = makeEnv()
    const r = sess('r', ['k'])
    const first = apply(emptyTowerState(), r, env)
    let state = apply(first.state, { type: 'remove', requestId: 'x1', memberId: 'm1' }, env).state
    state = apply(state, sess('u', ['k']), env).state
    expect(state.members[0].presence).toBe('active')
    state = apply(state, { type: 'remove', requestId: 'x2', memberId: 'm1' }, env).state
    const revision = state.revision
    const replay = apply(state, r, env)
    expect(replay.changed).toBe(false)
    expect(replay.state).toBe(state)
    expect(replay.state.revision).toBe(revision)
    expect(replay.memberId).toBe('m1')
    expect(replay.state.members[0].presence).toBe('removed')
  })

  it('does not issue a new member when a resolved request is replayed after an unbind', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), sess('r', ['k']), env).state
    const u = sess('u', ['k'])
    const resolved = apply(state, u, env)
    expect(resolved.memberId).toBe('m1')
    expect(resolved.state.members).toHaveLength(1)
    state = apply(
      resolved.state,
      { type: 'unbind-session', requestId: 'x1', memberId: 'm1', sessionKey: 'k' },
      env
    ).state
    const replay = apply(state, u, env)
    expect(replay.changed).toBe(false)
    expect(replay.state).toBe(state)
    expect(replay.memberId).toBe('m1')
    expect(replay.state.members).toHaveLength(1)
    expect(replay.state.nextEmployeeNo).toBe(2)
  })

  it('rejects a missing requestId, does not record failures, and keeps at most 256 requests', () => {
    const env = makeEnv()
    const noId = { type: 'remove', requestId: '', memberId: 'm1' } as const
    expect(apply(emptyTowerState(), noId, env).error).toBe('invalid')
    const state = apply(
      emptyTowerState(),
      { type: 'add-bot', requestId: 'a1', hostId: 'h1', botId: 'b', name: 'B' },
      env
    ).state
    const bad = apply(state, { type: 'remove', requestId: 'again', memberId: 'zz' }, env)
    expect(bad.error).toBe('unknown-member')
    const good = apply(state, { type: 'remove', requestId: 'again', memberId: 'm1' }, env)
    expect(good.changed).toBe(true)
    let s = good.state
    for (let i = 0; i < 300; i++) {
      s = apply(
        s,
        { type: 'set-role', requestId: `role-${i}`, memberId: 'm1', role: `r${i}` },
        env
      ).state
    }
    expect(s.acceptedRequests).toHaveLength(256)
    expect(s.acceptedRequests[0].requestId).toBe('role-44')
    expect(s.acceptedRequests[255].requestId).toBe('role-299')
  })

  it('leaves the state untouched when any intent type is applied twice', () => {
    const env = makeEnv()
    const steps: TowerIntent[] = [
      {
        type: 'sync-bots',
        listing: {
          hostId: 'local',
          complete: true,
          readAt: nextReadAt(),
          bots: [{ botId: 'a', name: 'A', createdAt: 1 }]
        }
      },
      {
        type: 'add-bot',
        requestId: 'q47',
        hostId: 'h1',
        botId: 'b',
        name: 'B',
        seat: { floor: 1, seat: 3 }
      },
      sess('r1', ['k']),
      { type: 'set-role', requestId: 'q48', memberId: 'm1', role: 'lead' },
      { type: 'set-profile', requestId: 'q49', memberId: 'm3', profile: { name: 'Z' } },
      { type: 'move-seat', requestId: 'q50', memberId: 'm2', seat: { floor: 1, seat: 1 } },
      { type: 'bind-session', requestId: 'q51', memberId: 'm3', sessionKey: 'k2' },
      { type: 'unbind-session', requestId: 'q52', memberId: 'm3', sessionKey: 'k' },
      { type: 'set-commander', requestId: 'q53', memberId: 'm1' },
      { type: 'remove', requestId: 'q54', memberId: 'm2' }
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
        readAt: nextReadAt(),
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
      readAt: nextReadAt(),
      bots: bots.map(([name, createdAt]) => ({ botId: `b-${name}`, name, createdAt }))
    }
  })

  it('admits no one from an incomplete listing, so the commander never leaves a hole behind', () => {
    const env = makeEnv()
    const empty = emptyTowerState()
    const partial = apply(
      empty,
      localList(false, [
        ['a', 1],
        ['b', 2],
        ['c', 3],
        ['d', 4],
        ['Fable 5.2', 6]
      ]),
      env
    )
    expect(partial.state).toBe(empty)
    expect(partial.changed).toBe(false)
    expect(partial.state.revision).toBe(0)
    const state = apply(
      empty,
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
    expect(state.members.map((m) => [m.lastKnownName, m.seat])).toEqual([
      ['a', { floor: 1, seat: 0 }],
      ['b', { floor: 1, seat: 2 }],
      ['c', { floor: 1, seat: 3 }],
      ['d', { floor: 1, seat: 4 }],
      ['e', { floor: 1, seat: 1 }],
      ['Fable 5.2', null]
    ])
    expect(state.commanderMemberId).toBe('m6')
    const plan = planTowerFloors(state)
    expect(plan.regularFloors).toBe(1)
    expect(plan.commanderFloor).toBe(2)
    expect(plan.floors[0].seats).toEqual(['m1', 'm5', 'm2', 'm3', 'm4'])
  })

  it('an incomplete listing renames a known member and does nothing else', () => {
    const env = makeEnv()
    const state = apply(
      emptyTowerState(),
      localList(true, [
        ['a', 1],
        ['b', 2]
      ]),
      env
    ).state
    const next = apply(
      state,
      {
        type: 'sync-bots',
        listing: {
          hostId: 'local',
          complete: false,
          readAt: nextReadAt(),
          bots: [
            { botId: 'b-a', name: 'Ann', createdAt: 1 },
            { botId: 'b-new', name: 'Fable 5.2', createdAt: 3 }
          ]
        }
      },
      env
    ).state
    expect(next.members).toEqual([{ ...state.members[0], lastKnownName: 'Ann' }, state.members[1]])
    expect(next.commanderMemberId).toBeNull()
    expect(next.nextEmployeeNo).toBe(3)
  })

  it('releases the seat of a seated bot it promotes before admitting newcomers', () => {
    const env = makeEnv()
    let state = emptyTowerState()
    for (const name of ['a', 'b', 'c', 'd', 'Fable 5.2']) {
      state = apply(
        state,
        { type: 'add-bot', requestId: `add-${name}`, hostId: 'local', botId: `b-${name}`, name },
        env
      ).state
    }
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
    const listing = () =>
      localList(true, [
        ['Fable 5.2', 1],
        ['fable 5.2', 2]
      ])
    let state = apply(emptyTowerState(), listing(), env).state
    expect(state.commanderMemberId).toBeNull()
    state = apply(state, { type: 'remove', requestId: 'q55', memberId: 'm1' }, env).state
    state = apply(state, listing(), env).state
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
      const swap = apply(state, { type: 'set-commander', requestId: 'q56', memberId: 'm7' }, env)
      expect(swap.changed).toBe(true)
      expect(swap.addedFloor).toBe(false)
      expect(swap.state.members[0].seat).toEqual({ floor: 2, seat: 0 })
      expect(floors(swap.state)).toEqual([2, 3])
    })

    it('is true for a real expansion and false when a floor is reclaimed', () => {
      const { state, env } = addBots(5)
      const grown = apply(
        state,
        { type: 'add-bot', requestId: 'q57', hostId: 'h1', botId: 'x', name: 'X' },
        env
      )
      expect(grown.addedFloor).toBe(true)
      expect(
        apply(grown.state, { type: 'remove', requestId: 'q58', memberId: grown.memberId! }, env)
          .addedFloor
      ).toBe(false)
    })
  })
})
