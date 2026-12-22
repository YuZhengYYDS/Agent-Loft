import { lowestFreeSeat, seat, type Draft } from './tower-draft'
import {
  TOWER_SEATS_PER_FLOOR,
  type TowerMemberRecord,
  type TowerState
} from './tower-state-contract'

export type TowerNormalizeResult =
  | { kind: 'ok'; state: TowerState; repaired: boolean }
  | { kind: 'unrecoverable'; reason: string }

function seatOutOfRange(floor: number, seatIndex: number): boolean {
  return (
    !Number.isInteger(floor) ||
    floor < 1 ||
    !Number.isInteger(seatIndex) ||
    seatIndex < 0 ||
    seatIndex >= TOWER_SEATS_PER_FLOOR
  )
}

function findUnrecoverable(state: TowerState): string | null {
  const ids = new Set<string>()
  const numbers = new Set<number>()
  for (const m of state.members) {
    if (ids.has(m.memberId)) {
      return `duplicate member id ${m.memberId}`
    }
    ids.add(m.memberId)
    if (numbers.has(m.employeeNo)) {
      return `duplicate employee number ${m.employeeNo}`
    }
    numbers.add(m.employeeNo)
    if (m.employeeNo >= state.nextEmployeeNo) {
      return `employee number ${m.employeeNo} is not below nextEmployeeNo ${state.nextEmployeeNo}`
    }
  }
  const seats = new Set<string>()
  const bots = new Set<string>()
  const sessionKeys = new Set<string>()
  for (const m of state.members) {
    if (m.presence === 'active' && m.seat && m.memberId !== state.commanderMemberId) {
      if (seatOutOfRange(m.seat.floor, m.seat.seat)) {
        return `member ${m.memberId} has a seat outside the building (floor ${m.seat.floor}, seat ${m.seat.seat})`
      }
      const key = `${m.seat.floor}:${m.seat.seat}`
      if (seats.has(key)) {
        return `two active members on floor ${m.seat.floor} seat ${m.seat.seat}`
      }
      seats.add(key)
    }
    if (m.source.kind === 'bot' && m.presence !== 'retired') {
      const key = `${m.source.hostId}\u0000${m.source.botId}`
      if (bots.has(key)) {
        return `bot ${m.source.botId} on host ${m.source.hostId} is bound to two members`
      }
      bots.add(key)
    }
    if (m.source.kind === 'session' && m.presence === 'active') {
      for (const key of new Set(m.source.sessionKeys)) {
        if (key.trim() === '') {
          continue
        }
        const scoped = `${m.source.hostId}\u0000${key}`
        if (sessionKeys.has(scoped)) {
          return `session key ${JSON.stringify(key)} on host ${m.source.hostId} is held by two active members`
        }
        sessionKeys.add(scoped)
      }
    }
  }
  for (const [hostId, readAt] of Object.entries(state.listingReadAt)) {
    if (!hostId || !Number.isFinite(readAt) || readAt <= 0) {
      return `invalid listingReadAt entry for host ${JSON.stringify(hostId)}`
    }
  }
  return null
}

/** Checks a state read from disk and repairs what is safe to repair; a repaired state has revision + 1. */
export function normalizeTowerState(state: TowerState): TowerNormalizeResult {
  const reason = findUnrecoverable(state)
  if (reason) {
    return { kind: 'unrecoverable', reason }
  }
  const draft: Draft = {
    members: [...state.members],
    nextEmployeeNo: state.nextEmployeeNo,
    commanderMemberId: state.commanderMemberId,
    commanderChosenByOwner: state.commanderChosenByOwner,
    dirty: false
  }
  const indexOf = (id: string): number => draft.members.findIndex((m) => m.memberId === id)

  const seatless = draft.members
    .filter((m) => m.presence === 'active' && !m.seat && m.memberId !== draft.commanderMemberId)
    .sort((a, b) => a.employeeNo - b.employeeNo)
  for (const m of seatless) {
    seat(draft, m.memberId, lowestFreeSeat(draft))
    draft.dirty = true
  }

  const exists = new Set(draft.members.map((m) => m.memberId))
  const acceptedRequests = state.acceptedRequests.filter(
    (r) => r.memberId === null || exists.has(r.memberId)
  )
  if (acceptedRequests.length !== state.acceptedRequests.length) {
    draft.dirty = true
  }

  for (let i = 0; i < draft.members.length; i++) {
    const m = draft.members[i]
    if (m.source.kind !== 'session') {
      continue
    }
    const kept = m.source.sessionKeys.filter((key) => key.trim() !== '')
    if (kept.length !== m.source.sessionKeys.length) {
      draft.members[i] = { ...m, source: { ...m.source, sessionKeys: kept } }
      draft.dirty = true
    }
  }

  if (draft.commanderMemberId !== null && !exists.has(draft.commanderMemberId)) {
    draft.commanderMemberId = null
    draft.dirty = true
  }

  if (draft.commanderMemberId !== null) {
    const index = indexOf(draft.commanderMemberId)
    const commander: TowerMemberRecord = draft.members[index]
    if (commander.presence === 'active' && commander.seat) {
      draft.members[index] = { ...commander, seat: null }
      draft.dirty = true
    }
  }

  if (!draft.dirty) {
    return { kind: 'ok', state, repaired: false }
  }
  return {
    kind: 'ok',
    repaired: true,
    state: {
      ...state,
      revision: state.revision + 1,
      commanderMemberId: draft.commanderMemberId,
      members: draft.members,
      acceptedRequests
    }
  }
}
