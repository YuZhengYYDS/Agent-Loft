import { describe, expect, it } from 'vitest'
import { apply, addBots, makeEnv } from './tower-reducer-test-helpers'
import { emptyTowerState } from './tower-state-reducer'
import type { TowerIntent, TowerState } from './tower-state-contract'

const profile = { name: 'S', avatar: null, avatarColor: null, avatarOutfit: null }

function session(requestId: string, hostId: string, keys: string[], worktreeId = 'w'): TowerIntent {
  return {
    type: 'add-session',
    requestId,
    source: { kind: 'session', hostId, worktreeId, agent: 'codex', sessionKeys: keys },
    profile,
    role: null
  }
}

function keysOf(state: TowerState, index: number): readonly string[] | null {
  const source = state.members[index].source
  return source.kind === 'session' ? source.sessionKeys : null
}

describe('intent validation', () => {
  it('rejects blank ids on every intent type without recording anything', () => {
    const { state, env } = addBots(1)
    const sessionState = apply(state, session('s0', 'h1', ['k']), env).state
    const bad: TowerIntent[] = [
      { type: 'add-bot', requestId: '  ', hostId: 'h', botId: 'b', name: 'n' },
      { type: 'add-bot', requestId: 'r', hostId: ' ', botId: 'b', name: 'n' },
      { type: 'add-bot', requestId: 'r', hostId: 'h', botId: '', name: 'n' },
      session(' ', 'h1', ['k2']),
      session('r', 'h1', []),
      session('r', 'h1', ['', ' ']),
      session('r', 'h1', ['good', ' ']),
      { type: 'remove', requestId: 'r', memberId: ' ' },
      { type: 'remove', requestId: '', memberId: 'm1' },
      { type: 'set-commander', requestId: 'r', memberId: '  ' },
      { type: 'set-role', requestId: 'r', memberId: '', role: 'x' },
      { type: 'set-profile', requestId: 'r', memberId: ' ', profile: { name: 'n' } },
      { type: 'move-seat', requestId: 'r', memberId: ' ', seat: { floor: 1, seat: 1 } },
      { type: 'bind-session', requestId: 'r', memberId: 'm2', sessionKey: '  ' },
      { type: 'bind-session', requestId: 'r', memberId: ' ', sessionKey: 'k' },
      { type: 'unbind-session', requestId: 'r', memberId: 'm2', sessionKey: '' },
      { type: 'unbind-session', requestId: ' ', memberId: 'm2', sessionKey: 'k' }
    ]
    for (const intent of bad) {
      const result = apply(sessionState, intent, env)
      expect(result.error).toBe('invalid')
      expect(result.changed).toBe(false)
      expect(result.state).toBe(sessionState)
    }
    expect(sessionState.acceptedRequests.map((r) => r.requestId)).toEqual(['add-h1-1', 's0'])
  })

  it('accepts set-commander with a null member', () => {
    const { state, env } = addBots(1)
    const result = apply(state, { type: 'set-commander', requestId: 'r', memberId: null }, env)
    expect(result.error).toBeNull()
    expect(result.state.commanderChosenByOwner).toBe(true)
  })

  it('rejects a listing with a blank host or a bad readAt', () => {
    const empty = emptyTowerState()
    for (const [hostId, readAt] of [
      [' ', 1],
      ['h', 0],
      ['h', -1],
      ['h', Number.NaN],
      ['h', Number.POSITIVE_INFINITY]
    ] as const) {
      const result = apply(
        empty,
        { type: 'sync-bots', listing: { hostId, complete: true, readAt, bots: [] } },
        makeEnv()
      )
      expect(result.error).toBe('invalid')
      expect(result.state).toBe(empty)
    }
  })

  it('requires exactly one key and non-blank source fields in add-session', () => {
    const state = apply(emptyTowerState(), session('ok', 'h1', ['k']), makeEnv()).state
    const withSource = (
      source: Partial<Extract<TowerIntent, { type: 'add-session' }>['source']>
    ): TowerIntent => {
      const base = session('r', 'h1', ['k2'])
      return base.type === 'add-session' ? { ...base, source: { ...base.source, ...source } } : base
    }
    const bad: TowerIntent[] = [
      session('r', 'h1', []),
      session('r', 'h1', ['a', 'b']),
      session('r', 'h1', ['d', 'd']),
      session('r', 'h1', [' ']),
      session('r', ' ', ['k2']),
      session('r', 'h1', ['k2'], ' '),
      withSource({ agent: '  ' })
    ]
    for (const intent of bad) {
      const result = apply(state, intent, makeEnv())
      expect(result.error).toBe('invalid')
      expect(result.state).toBe(state)
    }
  })
})

describe('session identity is host plus key', () => {
  it('makes two members from the same key on two hosts, in either order', () => {
    for (const order of [
      ['local', 'runtime:r'],
      ['runtime:r', 'local']
    ]) {
      const env = makeEnv()
      let state = apply(emptyTowerState(), session('a', order[0], ['dup'], 'w1'), env).state
      state = apply(state, session('b', order[1], ['dup'], 'w2'), env).state
      expect(state.members.map((m) => [m.memberId, m.employeeNo, m.presence])).toEqual([
        ['m1', 1, 'active'],
        ['m2', 2, 'active']
      ])
    }
  })

  it('resolves the same host and key to the original member and updates its workspace', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), session('a', 'local', ['dup'], 'w1'), env).state
    const again = apply(state, session('b', 'local', ['dup'], 'w1'), env)
    expect(again.memberId).toBe('m1')
    expect(again.state.members).toHaveLength(1)
    const moved = apply(again.state, session('c', 'local', ['dup'], 'w9'), env)
    expect(moved.memberId).toBe('m1')
    expect(moved.state.members).toHaveLength(1)
    const source = moved.state.members[0].source
    expect(source.kind === 'session' && source.worktreeId).toBe('w9')
    state = moved.state
    expect(state.nextEmployeeNo).toBe(2)
  })

  it('removes and restores each host independently, whatever the workspace', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), session('a', 'local', ['dup'], 'w1'), env).state
    state = apply(state, session('b', 'runtime:r', ['dup'], 'w2'), env).state
    state = apply(state, { type: 'remove', requestId: 'x1', memberId: 'm1' }, env).state
    expect(state.members.map((m) => m.presence)).toEqual(['removed', 'active'])
    const back = apply(state, session('c', 'local', ['dup'], 'w7'), env)
    expect(back.memberId).toBe('m1')
    expect(back.state.members.map((m) => [m.employeeNo, m.presence])).toEqual([
      [1, 'active'],
      [2, 'active']
    ])
    const source = back.state.members[0].source
    expect(source.kind === 'session' && source.worktreeId).toBe('w7')
    const afterSecond = apply(back.state, { type: 'remove', requestId: 'x2', memberId: 'm2' }, env)
    const second = apply(afterSecond.state, session('d', 'runtime:r', ['dup'], 'w2'), env)
    expect(second.memberId).toBe('m2')
    expect(second.state.members[0].presence).toBe('active')
  })

  it('binds the same key on another host but rejects it on the same host', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), session('a', 'local', ['dup']), env).state
    state = apply(state, session('b', 'runtime:r', ['other']), env).state
    const bound = apply(
      state,
      { type: 'bind-session', requestId: 'x1', memberId: 'm2', sessionKey: 'dup' },
      env
    )
    expect(bound.error).toBeNull()
    expect(keysOf(bound.state, 1)).toEqual(['other', 'dup'])
    state = apply(bound.state, session('c', 'local', ['second']), env).state
    const clash = apply(
      state,
      { type: 'bind-session', requestId: 'x2', memberId: 'm3', sessionKey: 'dup' },
      env
    )
    expect(clash.error).toBe('invalid')
    expect(clash.state).toBe(state)
  })
})

describe('stale listings', () => {
  const list = (ids: string[], readAt: number, complete = true): TowerIntent => ({
    type: 'sync-bots',
    listing: {
      hostId: 'h1',
      complete,
      readAt,
      bots: ids.map((id, i) => ({ botId: id, name: id, createdAt: i }))
    }
  })

  it('ignores an older complete listing, accepts a newer one and ignores a replay', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), list(['b', 'c'], 10), env).state
    expect(state.listingReadAt).toEqual({ h1: 10 })
    const stale = apply(state, list(['b'], 5), env)
    expect(stale.changed).toBe(false)
    expect(stale.state).toBe(state)
    expect(stale.state.revision).toBe(1)
    expect(stale.state.members.map((m) => m.presence)).toEqual(['active', 'active'])
    const fresh = apply(state, list(['b'], 11), env)
    expect(fresh.state.members.map((m) => m.presence)).toEqual(['active', 'retired'])
    expect(fresh.state.listingReadAt).toEqual({ h1: 11 })
    state = fresh.state
    const replay = apply(state, list(['b'], 11), env)
    expect(replay.changed).toBe(false)
    expect(replay.state).toBe(state)
  })

  it('an incomplete listing that changes no one is not recorded, and one that renames is', () => {
    const env = makeEnv()
    const state = apply(emptyTowerState(), list(['b', 'c'], 10), env).state
    const newer = apply(state, list([], 12, false), env)
    expect(newer.changed).toBe(false)
    expect(newer.state).toBe(state)
    const renamed = apply(
      state,
      {
        type: 'sync-bots',
        listing: {
          hostId: 'h1',
          complete: false,
          readAt: 13,
          bots: [{ botId: 'b', name: 'B2', createdAt: 0 }]
        }
      },
      env
    )
    expect(renamed.state.listingReadAt).toEqual({ h1: 13 })
    expect(renamed.state.revision).toBe(2)
    expect(renamed.state.members.map((m) => [m.lastKnownName, m.presence])).toEqual([
      ['B2', 'active'],
      ['c', 'active']
    ])
    const older = apply(renamed.state, list(['z'], 11, false), env)
    expect(older.changed).toBe(false)
    expect(older.state).toBe(renamed.state)
  })

  it('tracks each host on its own', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), list(['b'], 10), env).state
    state = apply(
      state,
      { type: 'sync-bots', listing: { hostId: 'h2', complete: true, readAt: 3, bots: [] } },
      env
    ).state
    expect(state.listingReadAt).toEqual({ h1: 10, h2: 3 })
  })
})

describe('sync-bots batch validation', () => {
  const botList = (
    ids: string[],
    readAt: number,
    hostId = 'h1'
  ): Extract<TowerIntent, { type: 'sync-bots' }> => ({
    type: 'sync-bots',
    listing: {
      hostId,
      complete: true,
      readAt,
      bots: ids.map((id, i) => ({ botId: id, name: id, createdAt: i }))
    }
  })

  it('rejects the whole listing when one botId is blank and retires nobody', () => {
    const env = makeEnv()
    const state = apply(emptyTowerState(), botList(['a', 'b'], 10), env).state
    const result = apply(state, botList(['a', '  ', 'b'], 11), env)
    expect(result.error).toBe('invalid')
    expect(result.state).toBe(state)
    expect(result.state.members.map((m) => m.presence)).toEqual(['active', 'active'])
    expect(apply(state, botList(['a', ''], 12), env).error).toBe('invalid')
  })

  it('rejects a blank host and a readAt that is not a finite positive number', () => {
    const state = emptyTowerState()
    const stringReadAt: number = JSON.parse('"5"')
    for (const bad of [
      botList(['a'], 5, ' '),
      botList(['a'], Number.NaN),
      botList(['a'], 0),
      botList(['a'], -3),
      botList(['a'], stringReadAt)
    ]) {
      const result = apply(state, bad, makeEnv())
      expect(result.error).toBe('invalid')
      expect(result.state).toBe(state)
    }
  })
})

describe('one record per bot and one record per session key', () => {
  it('never restores another record when the bot already has an active one', () => {
    const rec = (id: string, no: number, presence: 'active' | 'retired') => ({
      memberId: id,
      employeeNo: no,
      source: { kind: 'bot' as const, hostId: 'h1', botId: 'b' },
      presence,
      seat: presence === 'active' ? { floor: 1 as const, seat: 0 as const } : null,
      lastSeat: null,
      joinedAt: 1,
      lastKnownName: 'b',
      roleOverride: null,
      profile: null
    })
    const corrupt: TowerState = {
      ...emptyTowerState(),
      nextEmployeeNo: 3,
      members: [rec('m1', 1, 'retired'), rec('m2', 2, 'active')]
    }
    const env = makeEnv()
    const added = apply(
      corrupt,
      { type: 'add-bot', requestId: 'a', hostId: 'h1', botId: 'b', name: 'b' },
      env
    )
    expect(added.memberId).toBe('m2')
    expect(added.state.members.map((m) => m.presence)).toEqual(['retired', 'active'])
    const synced = apply(
      corrupt,
      {
        type: 'sync-bots',
        listing: {
          hostId: 'h1',
          complete: true,
          readAt: 5,
          bots: [{ botId: 'b', name: 'b', createdAt: 1 }]
        }
      },
      env
    )
    expect(synced.state.members.map((m) => m.presence)).toEqual(['retired', 'active'])
  })

  it('moves a key from a removed member to the member it is bound to', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), session('a', 'h1', ['k']), env).state
    state = apply(state, { type: 'remove', requestId: 'x1', memberId: 'm1' }, env).state
    state = apply(state, session('b', 'h1', ['other']), env).state
    state = apply(
      state,
      { type: 'bind-session', requestId: 'x2', memberId: 'm2', sessionKey: 'k' },
      env
    ).state
    expect(keysOf(state, 0)).toEqual([])
    expect(keysOf(state, 1)).toEqual(['other', 'k'])
    const again = apply(state, session('c', 'h1', ['k']), env)
    expect(again.memberId).toBe('m2')
    expect(again.state.members).toHaveLength(2)
  })

  it('has a single restore candidate after a chain of owners', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), session('a', 'h1', ['k']), env).state
    state = apply(state, { type: 'remove', requestId: 'x1', memberId: 'm1' }, env).state
    state = apply(state, session('b', 'h1', ['y']), env).state
    state = apply(
      state,
      { type: 'bind-session', requestId: 'x2', memberId: 'm2', sessionKey: 'k' },
      env
    ).state
    state = apply(state, { type: 'remove', requestId: 'x3', memberId: 'm2' }, env).state
    const back = apply(state, session('c', 'h1', ['k']), env)
    expect(back.memberId).toBe('m2')
    expect(keysOf(back.state, 0)).toEqual([])
    expect(keysOf(back.state, 1)).toEqual(['y', 'k'])
    expect(back.state.members.map((m) => m.presence)).toEqual(['removed', 'active'])
  })
})
