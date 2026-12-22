import { describe, expect, it } from 'vitest'
import { apply, makeEnv } from './tower-reducer-test-helpers'
import { emptyTowerState } from './tower-state-reducer'
import type { TowerIntent, TowerSeatRef } from './tower-state-contract'

describe('caller objects are not kept by the state', () => {
  const session = (
    keys: string[],
    profile = { name: 'S', avatar: null, avatarColor: null, avatarOutfit: null }
  ): Extract<TowerIntent, { type: 'add-session' }> => ({
    type: 'add-session',
    requestId: 's1',
    source: { kind: 'session', hostId: 'h1', worktreeId: 'w', agent: 'codex', sessionKeys: keys },
    profile,
    role: null
  })

  it('add-bot copies an explicit seat', () => {
    const ref: TowerSeatRef = { floor: 1, seat: 2 }
    const result = apply(
      emptyTowerState(),
      {
        type: 'add-bot',
        requestId: 'a',
        hostId: 'h1',
        botId: 'a',
        name: 'A',
        seat: ref
      },
      makeEnv()
    )
    const snapshot = JSON.stringify(result.state)
    ref.seat = 4
    ref.floor = 9
    expect(JSON.stringify(result.state)).toBe(snapshot)
    expect(result.state.members[0].seat).toEqual({ floor: 1, seat: 2 })
  })

  it('move-seat copies the target seat', () => {
    const env = makeEnv()
    const added = apply(
      emptyTowerState(),
      { type: 'add-bot', requestId: 'a', hostId: 'h1', botId: 'a', name: 'A' },
      env
    )
    const ref: TowerSeatRef = { floor: 1, seat: 1 }
    const moved = apply(
      added.state,
      { type: 'move-seat', requestId: 'm', memberId: 'm1', seat: ref },
      env
    )
    ref.seat = 3
    expect(moved.state.members[0].seat).toEqual({ floor: 1, seat: 1 })
  })

  it('add-session copies the seat, key list, source and profile', () => {
    const ref: TowerSeatRef = { floor: 1, seat: 3 }
    const keys = ['k']
    const profile = { name: 'S', avatar: null, avatarColor: null, avatarOutfit: null }
    const intent = { ...session(keys, profile), seat: ref }
    const result = apply(emptyTowerState(), intent, makeEnv())
    ref.seat = 4
    keys.push('x')
    profile.name = 'Changed'
    intent.source.hostId = 'other'
    const member = result.state.members[0]
    expect(member.seat).toEqual({ floor: 1, seat: 3 })
    expect(member.source).toEqual({
      kind: 'session',
      hostId: 'h1',
      worktreeId: 'w',
      agent: 'codex',
      sessionKeys: ['k']
    })
    expect(member.profile).toEqual({
      name: 'S',
      avatar: null,
      avatarColor: null,
      avatarOutfit: null
    })
  })

  it('set-profile and bind-session copy what they store', () => {
    const env = makeEnv()
    let state = apply(emptyTowerState(), session(['k']), env).state
    const patch = { name: 'New' }
    state = apply(
      state,
      { type: 'set-profile', requestId: 'p', memberId: 'm1', profile: patch },
      env
    ).state
    patch.name = 'Changed'
    expect(state.members[0].profile?.name).toBe('New')
    const before = state.members[0].source
    const bound = apply(
      state,
      { type: 'bind-session', requestId: 'b', memberId: 'm1', sessionKey: 'x' },
      env
    )
    expect(before.kind === 'session' && before.sessionKeys).toEqual(['k'])
    expect(
      bound.state.members[0].source.kind === 'session' && bound.state.members[0].source.sessionKeys
    ).toEqual(['k', 'x'])
  })
})
