import { describe, expect, it } from 'vitest'
import { planTowerFloors } from './tower-floor-plan'
import { normalizeTowerState } from './tower-normalize'
import type { TowerMemberRecord, TowerSeatIndex, TowerState } from './tower-state-contract'

function member(
  id: string,
  employeeNo: number,
  over: Partial<TowerMemberRecord> = {}
): TowerMemberRecord {
  return {
    memberId: id,
    employeeNo,
    source: { kind: 'bot', hostId: 'h', botId: `b${employeeNo}` },
    presence: 'active',
    seat: { floor: 1, seat: 0 },
    lastSeat: null,
    joinedAt: 1,
    lastKnownName: id,
    roleOverride: null,
    profile: null,
    ...over
  }
}

function sessionMember(
  id: string,
  employeeNo: number,
  hostId: string,
  keys: string[],
  over: Partial<TowerMemberRecord> = {}
) {
  return member(id, employeeNo, {
    source: { kind: 'session', hostId, worktreeId: 'w', agent: 'codex', sessionKeys: keys },
    ...over
  })
}

function stateOf(members: TowerMemberRecord[], over: Partial<TowerState> = {}): TowerState {
  return {
    schemaVersion: 1,
    revision: 5,
    nextEmployeeNo: 10,
    commanderMemberId: null,
    commanderSince: null,
    commanderChosenByOwner: false,
    members,
    acceptedRequests: [],
    listingReadAt: {},
    ...over
  }
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const v of Object.values(value)) {
      deepFreeze(v)
    }
    Object.freeze(value)
  }
  return value
}

function ok(state: TowerState) {
  const result = normalizeTowerState(deepFreeze(state))
  if (result.kind !== 'ok') {
    throw new Error(result.reason)
  }
  return result
}

describe('normalizeTowerState repairs', () => {
  it('returns a clean state as the identical object', () => {
    const clean = deepFreeze(
      stateOf([member('m1', 1), member('m2', 2, { seat: { floor: 1, seat: 2 } })], {
        commanderMemberId: null,
        acceptedRequests: [{ requestId: 'r', memberId: 'm1' }],
        listingReadAt: { h: 5 }
      })
    )
    const result = normalizeTowerState(clean)
    expect(result).toEqual({ kind: 'ok', state: clean, repaired: false })
    expect(result.kind === 'ok' && result.state).toBe(clean)
  })

  it('seats seatless active members in employee number order', () => {
    const result = ok(
      stateOf([
        member('m1', 1),
        member('a', 5, { seat: null }),
        member('b', 4, { seat: null }),
        member('gone', 6, { seat: null, presence: 'removed' })
      ])
    )
    expect(result.repaired).toBe(true)
    expect(result.state.revision).toBe(6)
    expect(result.state.members.map((m) => m.seat)).toEqual([
      { floor: 1, seat: 0 },
      { floor: 1, seat: 3 },
      { floor: 1, seat: 2 },
      null
    ])
  })

  it('opens a new floor only when every seat is taken', () => {
    const seats: TowerSeatIndex[] = [0, 1, 2, 3, 4]
    const full = seats.map((seat, i) => member(`f${i}`, i + 1, { seat: { floor: 1, seat } }))
    const result = ok(stateOf([...full, member('x', 6, { seat: null })]))
    expect(result.state.members[5].seat).toEqual({ floor: 2, seat: 0 })
  })

  it('drops accepted requests naming a missing member and keeps null ones', () => {
    const result = ok(
      stateOf([member('m1', 1)], {
        acceptedRequests: [
          { requestId: 'a', memberId: 'm1' },
          { requestId: 'b', memberId: 'ghost' },
          { requestId: 'c', memberId: null }
        ]
      })
    )
    expect(result.state.acceptedRequests).toEqual([
      { requestId: 'a', memberId: 'm1' },
      { requestId: 'c', memberId: null }
    ])
    expect(result.state.revision).toBe(6)
  })

  it('drops blank session keys and keeps a keyless session member active', () => {
    const result = ok(
      stateOf([
        sessionMember('s1', 1, 'h', ['k', '', '  ']),
        sessionMember('s2', 2, 'h', ['', ' '], { seat: { floor: 1, seat: 2 } })
      ])
    )
    const keys = result.state.members.map((m) =>
      m.source.kind === 'session' ? m.source.sessionKeys : null
    )
    expect(keys).toEqual([['k'], []])
    expect(result.state.members[1].presence).toBe('active')
  })

  it('clears a commander id that names no member and keeps commanderChosenByOwner', () => {
    const result = ok(
      stateOf([member('m1', 1)], { commanderMemberId: 'ghost', commanderChosenByOwner: true })
    )
    expect(result.state.commanderMemberId).toBeNull()
    expect(result.state.commanderChosenByOwner).toBe(true)
  })

  it('clears the seat of a commander that sits on a regular seat and leaves it empty', () => {
    const result = ok(
      stateOf([member('m1', 1), member('m2', 2, { seat: { floor: 1, seat: 2 } })], {
        commanderMemberId: 'm1'
      })
    )
    expect(result.state.commanderMemberId).toBe('m1')
    expect(result.state.members[0].seat).toBeNull()
    expect(result.state.members[1].seat).toEqual({ floor: 1, seat: 2 })
    expect(planTowerFloors(result.state).floors[0].seats).toEqual([null, null, 'm2', null, null])
  })

  it('keeps a vacant office when the commander id names a retired or removed member', () => {
    const retired = deepFreeze(
      stateOf([member('m1', 1, { presence: 'retired', seat: null })], { commanderMemberId: 'm1' })
    )
    expect(normalizeTowerState(retired)).toEqual({ kind: 'ok', state: retired, repaired: false })
  })

  it('applies every repair together, deterministically and idempotently', () => {
    const messy = stateOf(
      [
        member('c', 1, { seat: { floor: 1, seat: 0 } }),
        member('b', 3, { seat: null }),
        member('a', 2, { seat: null }),
        sessionMember('s', 4, 'h', ['', 'k'], { seat: { floor: 1, seat: 2 } })
      ],
      { commanderMemberId: 'c', acceptedRequests: [{ requestId: 'r', memberId: 'ghost' }] }
    )
    const first = ok(messy)
    const second = ok(messy)
    expect(second).toEqual(first)
    expect(first.state.revision).toBe(6)
    expect(first.state.members.map((m) => m.seat)).toEqual([
      null,
      { floor: 1, seat: 3 },
      { floor: 1, seat: 0 },
      { floor: 1, seat: 2 }
    ])
    expect(first.state.acceptedRequests).toEqual([])
    const again = normalizeTowerState(first.state)
    expect(again).toEqual({ kind: 'ok', state: first.state, repaired: false })
    expect(again.kind === 'ok' && again.state).toBe(first.state)
  })
})

describe('normalizeTowerState unrecoverable', () => {
  const reason = (state: TowerState) => {
    const result = normalizeTowerState(deepFreeze(state))
    return result.kind === 'unrecoverable' ? result.reason : 'ok'
  }

  it('rejects duplicate member ids and employee numbers', () => {
    expect(
      reason(stateOf([member('m1', 1), member('m1', 2, { seat: { floor: 1, seat: 2 } })]))
    ).toBe('duplicate member id m1')
    expect(
      reason(stateOf([member('m1', 1), member('m2', 1, { seat: { floor: 1, seat: 2 } })]))
    ).toBe('duplicate employee number 1')
  })

  it('rejects an employee number at or above nextEmployeeNo', () => {
    expect(reason(stateOf([member('m1', 10)]))).toBe(
      'employee number 10 is not below nextEmployeeNo 10'
    )
  })

  it('rejects two active members on one seat', () => {
    expect(reason(stateOf([member('m1', 1), member('m2', 2)]))).toBe(
      'two active members on floor 1 seat 0'
    )
  })

  it('rejects a seat outside the building', () => {
    expect(reason(stateOf([member('m1', 1, { seat: { floor: 0, seat: 0 } })]))).toBe(
      'member m1 has a seat outside the building (floor 0, seat 0)'
    )
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: deliberately corrupt seat index for the test
    const corrupt = { floor: 1, seat: 5 as 4 }
    expect(reason(stateOf([member('m1', 1, { seat: corrupt })]))).toBe(
      'member m1 has a seat outside the building (floor 1, seat 5)'
    )
  })

  it('rejects one bot with two records in any presence pair and either order', () => {
    const presences = ['active', 'removed', 'retired'] as const
    for (const first of presences) {
      for (const second of presences) {
        const a = member('m1', 1, {
          source: { kind: 'bot', hostId: 'h', botId: 'b1' },
          presence: first,
          seat: first === 'active' ? { floor: 1, seat: 0 } : null
        })
        const b = member('m2', 2, {
          source: { kind: 'bot', hostId: 'h', botId: 'b1' },
          presence: second,
          seat: second === 'active' ? { floor: 1, seat: 2 } : null
        })
        for (const order of [
          [a, b],
          [b, a]
        ]) {
          expect(reason(stateOf(order))).toBe('bot b1 on host h has two member records')
        }
      }
    }
  })

  it('allows the same botId on two hosts', () => {
    const other = member('m2', 2, {
      source: { kind: 'bot', hostId: 'h2', botId: 'b1' },
      seat: { floor: 1, seat: 2 }
    })
    const first = member('m1', 1, { source: { kind: 'bot', hostId: 'h', botId: 'b1' } })
    expect(reason(stateOf([first, other]))).toBe('ok')
  })

  it('rejects blank source fields', () => {
    expect(
      reason(stateOf([member('m1', 1, { source: { kind: 'bot', hostId: 'h', botId: ' ' } })]))
    ).toBe('member m1 has a blank source botId')
    expect(reason(stateOf([sessionMember('s1', 1, ' ', ['k'])]))).toBe(
      'member s1 has a blank source hostId'
    )
    const noTree = member('s2', 2, {
      source: { kind: 'session', hostId: 'h', worktreeId: ' ', agent: 'codex', sessionKeys: ['k'] }
    })
    expect(reason(stateOf([noTree]))).toBe('member s2 has a blank source worktreeId')
    const noAgent = member('s3', 3, {
      source: { kind: 'session', hostId: 'h', worktreeId: 'w', agent: '', sessionKeys: ['k'] }
    })
    expect(reason(stateOf([noAgent]))).toBe('member s3 has a blank source agent')
  })

  it('rejects one session key on two active members of one host but not on two hosts', () => {
    const two = (hostB: string) =>
      stateOf([
        sessionMember('s1', 1, 'h', ['dup']),
        sessionMember('s2', 2, hostB, ['dup'], { seat: { floor: 1, seat: 2 } })
      ])
    expect(reason(two('h'))).toBe('session key "dup" on host h is held by two active members')
    expect(reason(two('runtime:r'))).toBe('ok')
  })

  it('rejects an invalid listingReadAt entry and keeps good ones', () => {
    expect(reason(stateOf([], { listingReadAt: { h: 0 } }))).toBe(
      'invalid listingReadAt entry for host "h"'
    )
    expect(reason(stateOf([], { listingReadAt: { '': 3 } }))).toBe(
      'invalid listingReadAt entry for host ""'
    )
    expect(reason(stateOf([], { listingReadAt: { h: 3, other: 9 } }))).toBe('ok')
  })
})

describe('normalizeTowerState seats and keys', () => {
  it('clears retired, removed and commander seats in the first pass, keeping lastSeat and the binding', () => {
    const messy = stateOf(
      [
        member('c', 1, { seat: { floor: 1, seat: 0 } }),
        member('r', 2, {
          presence: 'retired',
          seat: { floor: 1, seat: 2 },
          lastSeat: { floor: 1, seat: 3 }
        }),
        member('x', 3, { presence: 'removed', seat: { floor: 1, seat: 4 }, lastSeat: null }),
        member('a', 4, { seat: { floor: 1, seat: 1 } })
      ],
      { commanderMemberId: 'c' }
    )
    const first = ok(messy)
    expect(first.repaired).toBe(true)
    expect(first.state.revision).toBe(6)
    expect(first.state.commanderMemberId).toBe('c')
    expect(first.state.members.map((m) => [m.seat, m.lastSeat])).toEqual([
      [null, { floor: 1, seat: 0 }],
      [null, { floor: 1, seat: 3 }],
      [null, { floor: 1, seat: 4 }],
      [{ floor: 1, seat: 1 }, null]
    ])
    const again = normalizeTowerState(first.state)
    expect(again.kind === 'ok' && again.repaired).toBe(false)
    expect(again.kind === 'ok' && again.state).toBe(first.state)
  })

  it('clears a retired commander that kept an ordinary seat', () => {
    const result = ok(
      stateOf([member('c', 1, { presence: 'retired', seat: { floor: 1, seat: 0 } })], {
        commanderMemberId: 'c'
      })
    )
    expect(result.state.members[0]).toMatchObject({ seat: null, lastSeat: { floor: 1, seat: 0 } })
    expect(result.state.commanderMemberId).toBe('c')
  })

  it('leaves a session key on its active holder and strips it from removed records', () => {
    const result = ok(
      stateOf([
        sessionMember('s1', 1, 'h', ['dup'], { presence: 'removed', seat: null }),
        sessionMember('s2', 2, 'h', ['dup', 'own'], { seat: { floor: 1, seat: 2 } })
      ])
    )
    expect(
      result.state.members.map((m) => (m.source.kind === 'session' ? m.source.sessionKeys : null))
    ).toEqual([[], ['dup', 'own']])
  })

  it('keeps a key on the removed record with the highest employee number when nobody is active', () => {
    const removed = (id: string, no: number, keys: string[]) =>
      sessionMember(id, no, 'h', keys, { presence: 'removed', seat: null })
    const messy = stateOf([
      removed('s2', 2, ['dup', 'two']),
      removed('s5', 5, ['dup']),
      removed('s3', 3, ['dup', 'three'])
    ])
    const first = ok(messy)
    expect(
      first.state.members.map((m) => (m.source.kind === 'session' ? m.source.sessionKeys : null))
    ).toEqual([['two'], ['dup'], ['three']])
    const again = normalizeTowerState(first.state)
    expect(again.kind === 'ok' && again.state).toBe(first.state)
  })

  it('does not touch the same key on two hosts and still rejects two active holders', () => {
    const two = stateOf([
      sessionMember('s1', 1, 'h', ['dup'], { presence: 'removed', seat: null }),
      sessionMember('s2', 2, 'h2', ['dup'], { presence: 'removed', seat: null })
    ])
    const result = normalizeTowerState(deepFreeze(two))
    expect(result).toEqual({ kind: 'ok', state: two, repaired: false })
  })
})
