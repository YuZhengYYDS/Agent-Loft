import { lowestFreeSeat, seat, type Draft } from './tower-draft'
import { isValidTowerSeat } from './tower-floor-plan'
import {
  TOWER_SEATS_PER_FLOOR,
  type TowerMemberRecord,
  type TowerState
} from './tower-state-contract'

export type TowerNormalizeResult =
  | { kind: 'ok'; state: TowerState; repaired: boolean }
  | { kind: 'unrecoverable'; reason: string }

function blankText(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === ''
}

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
    const blankField =
      m.source.kind === 'bot'
        ? (['hostId', 'botId'] as const).find((f) => blankText(m.source[f]))
        : (['hostId', 'worktreeId', 'agent'] as const).find((f) => blankText(m.source[f]))
    if (blankField) {
      return `member ${m.memberId} has a blank source ${blankField}`
    }
    if (m.source.kind === 'bot') {
      const key = `${m.source.hostId}\u0000${m.source.botId}`
      if (bots.has(key)) {
        return `bot ${m.source.botId} on host ${m.source.hostId} has two member records`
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

/** Drops blank and repeated keys, then leaves each (host, key) on one record: the active holder, else the highest employee number. */
function repairSessionKeys(draft: Draft): void {
  const keeper = new Map<string, TowerMemberRecord>()
  for (const m of draft.members) {
    if (m.source.kind !== 'session') {
      continue
    }
    for (const key of m.source.sessionKeys) {
      const scoped = `${m.source.hostId}\u0000${key}`
      const current = keeper.get(scoped)
      const wins =
        !current ||
        (m.presence === 'active' && current.presence !== 'active') ||
        (m.presence === current.presence && m.employeeNo > current.employeeNo)
      if (wins) {
        keeper.set(scoped, m)
      }
    }
  }
  for (let i = 0; i < draft.members.length; i++) {
    const m = draft.members[i]
    if (m.source.kind !== 'session') {
      continue
    }
    const hostId = m.source.hostId
    const seen = new Set<string>()
    const kept = m.source.sessionKeys.filter((key) => {
      const first = !seen.has(key)
      seen.add(key)
      return first && key.trim() !== '' && keeper.get(`${hostId}\u0000${key}`) === m
    })
    if (kept.length !== m.source.sessionKeys.length) {
      draft.members[i] = { ...m, source: { ...m.source, sessionKeys: kept } }
      draft.dirty = true
    }
  }
}

/** A state as a file may hold it: one written before commanderSince existed has none. */
export type TowerStoredState = Omit<TowerState, 'commanderSince'> & {
  commanderSince?: number | null
}

function hasCommanderSince(stored: TowerStoredState): stored is TowerState {
  return stored.commanderSince !== undefined
}

/** Checks a state read from disk and repairs what is safe to repair; a repaired state has revision + 1. */
export function normalizeTowerState(stored: TowerStoredState): TowerNormalizeResult {
  const state = hasCommanderSince(stored) ? stored : { ...stored, commanderSince: null }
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
  // Only active members hold an ordinary seat; the commander and everyone else gets theirs cleared, remembered in lastSeat.
  for (let i = 0; i < draft.members.length; i++) {
    const m = draft.members[i]
    const mustBeSeatless = m.presence !== 'active' || m.memberId === draft.commanderMemberId
    if (mustBeSeatless && m.seat) {
      const remembered = m.lastSeat ?? (isValidTowerSeat(m.seat) ? m.seat : null)
      draft.members[i] = { ...m, seat: null, lastSeat: remembered }
      draft.dirty = true
    }
  }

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

  repairSessionKeys(draft)

  if (draft.commanderMemberId !== null && !exists.has(draft.commanderMemberId)) {
    draft.commanderMemberId = null
    draft.dirty = true
  }
  // No commander has no term; a missing start reads as never recorded.
  const commanderSince = draft.commanderMemberId === null ? null : state.commanderSince
  if (commanderSince !== stored.commanderSince) {
    draft.dirty = true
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
      commanderSince,
      members: draft.members,
      acceptedRequests
    }
  }
}
