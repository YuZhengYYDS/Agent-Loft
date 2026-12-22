import { isDeepStrictEqual } from 'node:util'
import { expect, it } from 'vitest'
import { applyTowerIntent, emptyTowerState } from '../../shared/tower/tower-state-reducer'
import type {
  TowerIntent,
  TowerSeatIndex,
  TowerState
} from '../../shared/tower/tower-state-contract'
import { readTowerState } from './tower-state-file'

const SEATS: readonly TowerSeatIndex[] = [0, 1, 2, 3, 4]

/** A fixed sequence, so a failure names the same step every run. */
function sequence(seed: number): (bound: number) => number {
  let value = seed
  return (bound) => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0
    return value % bound
  }
}

function nextIntent(state: TowerState, pick: (bound: number) => number, step: number): TowerIntent {
  const requestId = `r${step}`
  const hostId = `h${pick(2) + 1}`
  const members = state.members
  const anyMember = members.length ? members[pick(members.length)].memberId : 'nobody'
  const sessions = members.filter((m) => m.source.kind === 'session')
  const sessionMember = sessions.length ? sessions[pick(sessions.length)].memberId : 'nobody'
  const seat = { floor: pick(4) + 1, seat: SEATS[pick(5)] }
  const key = `key-${pick(60)}`
  switch (pick(12)) {
    case 0:
      return {
        type: 'sync-bots',
        listing: {
          hostId,
          complete: pick(3) > 0,
          readAt: step + 1,
          bots: Array.from({ length: pick(9) }, (_unused, index) => ({
            botId: `bot-${pick(14)}-${index % 3}`,
            name: pick(5) === 0 ? 'Fable 5.2' : `Bot ${index}`,
            createdAt: pick(100)
          }))
        }
      }
    case 1:
      return {
        type: 'add-bot',
        requestId,
        hostId,
        botId: `bot-${pick(14)}-0`,
        name: 'Added',
        ...(pick(2) ? { seat } : {})
      }
    case 2:
      return {
        type: 'add-session',
        requestId,
        source: {
          kind: 'session',
          hostId,
          worktreeId: `w${pick(3)}`,
          agent: 'codex',
          sessionKeys: [key]
        },
        profile: { name: `Session ${step}`, avatar: null, avatarColor: null, avatarOutfit: null },
        role: pick(2) ? 'Reviewer' : null,
        ...(pick(3) === 0 ? { seat } : {})
      }
    case 3:
      return { type: 'remove', requestId, memberId: anyMember }
    case 4:
      return { type: 'set-commander', requestId, memberId: pick(4) === 0 ? null : anyMember }
    case 5:
      return { type: 'set-role', requestId, memberId: anyMember, role: pick(2) ? ' Lead ' : null }
    case 6:
      return {
        type: 'set-profile',
        requestId,
        memberId: sessionMember,
        profile: { name: `P${step}` }
      }
    case 7:
      return { type: 'move-seat', requestId, memberId: anyMember, seat }
    case 8:
      return { type: 'unbind-session', requestId, memberId: sessionMember, sessionKey: key }
    default:
      // Most often, so some member fills up and meets the key limit.
      return {
        type: 'bind-session',
        requestId,
        memberId: sessionMember,
        sessionKey: `bound-${step}`
      }
  }
}

it('reads back, unrepaired and identical, every state a long run of intents produces', () => {
  const pick = sequence(20261222)
  let state = emptyTowerState()
  let ids = 0
  let changes = 0
  let refusedAtKeyLimit = 0
  let mostKeys = 0
  for (let step = 0; step < 4000; step++) {
    const intent = nextIntent(state, pick, step)
    const result = applyTowerIntent(state, intent, { now: step, newId: () => `m${++ids}` })
    if (!result.changed) {
      expect(result.state).toBe(state)
      const target =
        intent.type === 'bind-session'
          ? state.members.find((m) => m.memberId === intent.memberId)
          : undefined
      if (
        result.error === 'invalid' &&
        target?.source.kind === 'session' &&
        target.source.sessionKeys.length === 32
      ) {
        refusedAtKeyLimit += 1
      }
      continue
    }
    changes += 1
    state = result.state
    const stored: unknown = JSON.parse(JSON.stringify(state))
    const read = readTowerState(stored)
    if (read.kind !== 'ok' || read.repaired || !isDeepStrictEqual(read.state, stored)) {
      throw new Error(`step ${step} (${intent.type}) wrote a state that does not read back`, {
        cause: read
      })
    }
    for (const member of state.members) {
      if (member.source.kind === 'session') {
        mostKeys = Math.max(mostKeys, member.source.sessionKeys.length)
      }
    }
  }
  // The run must have reached the limit and done real work, or it proves nothing.
  expect(mostKeys).toBe(32)
  expect(refusedAtKeyLimit).toBeGreaterThan(0)
  expect(changes).toBeGreaterThan(2000)
  expect(state.members.length).toBeGreaterThan(20)
  expect(state.acceptedRequests).toHaveLength(256)
})
