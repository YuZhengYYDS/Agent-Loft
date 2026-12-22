import { isValidTowerSeat, planTowerFloorsFromMembers } from './tower-floor-plan'
import {
  TOWER_SEAT_FILL_ORDER,
  type TowerMemberRecord,
  type TowerSeatRef
} from './tower-state-contract'

export type Env = { now: number; newId: () => string }

export type Draft = {
  members: TowerMemberRecord[]
  nextEmployeeNo: number
  commanderMemberId: string | null
  commanderChosenByOwner: boolean
  addedFloor: boolean
  dirty: boolean
}

export function sameSeat(a: TowerSeatRef | null, b: TowerSeatRef | null): boolean {
  return a === b || (!!a && !!b && a.floor === b.floor && a.seat === b.seat)
}

export function indexOfMember(draft: Draft, memberId: string): number {
  return draft.members.findIndex((m) => m.memberId === memberId)
}

export function patchMember(
  draft: Draft,
  memberId: string,
  patch: Partial<TowerMemberRecord>
): void {
  const index = indexOfMember(draft, memberId)
  draft.members[index] = { ...draft.members[index], ...patch }
  draft.dirty = true
}

export function seatIsFree(draft: Draft, seat: TowerSeatRef): boolean {
  const plan = planTowerFloorsFromMembers(draft.members, draft.commanderMemberId)
  return seat.floor > plan.regularFloors || plan.floors[seat.floor - 1].seats[seat.seat] === null
}

export function lowestFreeSeat(draft: Draft): TowerSeatRef {
  const plan = planTowerFloorsFromMembers(draft.members, draft.commanderMemberId)
  for (const floor of plan.floors) {
    for (const seat of TOWER_SEAT_FILL_ORDER) {
      if (floor.seats[seat] === null) {
        return { floor: floor.floor, seat }
      }
    }
  }
  return { floor: plan.regularFloors + 1, seat: TOWER_SEAT_FILL_ORDER[0] }
}

/** Explicit seat if it is free and at most one floor above the building, then lastSeat if its floor still exists, else the lowest free. */
export function pickSeat(
  draft: Draft,
  explicit: TowerSeatRef | null | undefined,
  lastSeat: TowerSeatRef | null
): TowerSeatRef {
  const { regularFloors } = planTowerFloorsFromMembers(draft.members, draft.commanderMemberId)
  if (
    isValidTowerSeat(explicit) &&
    explicit.floor <= regularFloors &&
    seatIsFree(draft, explicit)
  ) {
    return explicit
  }
  if (
    isValidTowerSeat(lastSeat) &&
    lastSeat.floor <= regularFloors &&
    seatIsFree(draft, lastSeat)
  ) {
    return lastSeat
  }
  return lowestFreeSeat(draft)
}

export function seat(draft: Draft, memberId: string, ref: TowerSeatRef): void {
  const { regularFloors } = planTowerFloorsFromMembers(draft.members, draft.commanderMemberId)
  if (ref.floor > regularFloors) {
    draft.addedFloor = true
  }
  patchMember(draft, memberId, { seat: ref })
}

export function addMember(
  draft: Draft,
  env: Env,
  fields: Pick<
    TowerMemberRecord,
    'source' | 'lastKnownName' | 'roleOverride' | 'profile' | 'requestId'
  >,
  explicitSeat: TowerSeatRef | null | undefined,
  asCommander: boolean
): string {
  const memberId = env.newId()
  draft.members.push({
    memberId,
    employeeNo: draft.nextEmployeeNo,
    presence: 'active',
    seat: null,
    lastSeat: null,
    joinedAt: env.now,
    ...fields
  })
  draft.nextEmployeeNo += 1
  draft.dirty = true
  if (asCommander) {
    draft.commanderMemberId = memberId
  } else {
    seat(draft, memberId, pickSeat(draft, explicitSeat, null))
  }
  return memberId
}

// A commander that is not active leaves the top office vacant (its member id stays bound). When it
// returns it is the commander again with no regular seat, unless the owner named someone else meanwhile,
// in which case it comes back as an ordinary member and is seated by the normal rule.
export function restoreMember(
  draft: Draft,
  memberId: string,
  name: string,
  explicitSeat: TowerSeatRef | null | undefined
): void {
  const member = draft.members[indexOfMember(draft, memberId)]
  patchMember(draft, memberId, { presence: 'active', lastKnownName: name })
  if (draft.commanderMemberId !== memberId) {
    seat(draft, memberId, pickSeat(draft, explicitSeat, member.lastSeat))
  }
}

export function releaseSeat(draft: Draft, memberId: string): void {
  const member = draft.members[indexOfMember(draft, memberId)]
  patchMember(draft, memberId, { seat: null, lastSeat: member.seat ?? member.lastSeat })
}

export function findBot(
  draft: Draft,
  hostId: string,
  botId: string
): TowerMemberRecord | undefined {
  return draft.members.find(
    (m) => m.source.kind === 'bot' && m.source.hostId === hostId && m.source.botId === botId
  )
}
