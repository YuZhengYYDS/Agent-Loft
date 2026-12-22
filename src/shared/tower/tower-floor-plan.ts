import {
  TOWER_SEATS_PER_FLOOR,
  type TowerFloorPlan,
  type TowerFloorSeats,
  type TowerMemberRecord,
  type TowerSeatRef,
  type TowerState
} from './tower-state-contract'

export function isValidTowerSeat(seat: TowerSeatRef | null | undefined): seat is TowerSeatRef {
  return (
    !!seat &&
    Number.isInteger(seat.floor) &&
    seat.floor >= 1 &&
    Number.isInteger(seat.seat) &&
    seat.seat >= 0 &&
    seat.seat < TOWER_SEATS_PER_FLOOR
  )
}

export function planTowerFloorsFromMembers(
  members: readonly TowerMemberRecord[],
  commanderMemberId: string | null
): TowerFloorPlan {
  const taken = new Map<string, string>()
  let regularFloors = 1
  for (const member of members) {
    if (member.presence !== 'active' || member.memberId === commanderMemberId) {
      continue
    }
    if (!isValidTowerSeat(member.seat)) {
      continue
    }
    const key = `${member.seat.floor}:${member.seat.seat}`
    if (taken.has(key)) {
      continue
    }
    taken.set(key, member.memberId)
    regularFloors = Math.max(regularFloors, member.seat.floor)
  }
  const floors: TowerFloorSeats[] = []
  for (let floor = 1; floor <= regularFloors; floor++) {
    const seats: (string | null)[] = []
    for (let seat = 0; seat < TOWER_SEATS_PER_FLOOR; seat++) {
      seats.push(taken.get(`${floor}:${seat}`) ?? null)
    }
    floors.push({ floor, seats })
  }
  return { regularFloors, commanderFloor: regularFloors + 1, floors }
}

export function planTowerFloors(state: TowerState): TowerFloorPlan {
  return planTowerFloorsFromMembers(state.members, state.commanderMemberId)
}
