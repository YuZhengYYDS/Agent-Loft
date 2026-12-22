// Pure diff helpers for floor expansion, contraction, and newly seated arrival highlights.
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'
import type { TowerFloorView } from '../tower-view-contract'

export type NewlySeatedMember = {
  floor: number
  seat: TowerSeatIndex | 'commander'
  memberId: string
}

export type TowerFloorDiff = {
  addedRegularFloors: readonly number[]
  removedRegularFloors: readonly number[]
  newlySeated: readonly NewlySeatedMember[]
}

export const FLOOR_EXPANSION_DURATION_MS = 380
export const ARRIVAL_HIGHLIGHT_DURATION_MS = 2000

function regularFloorNumbers(floors: readonly TowerFloorView[]): Set<number> {
  const nums = new Set<number>()
  for (const floor of floors) {
    if (floor.kind === 'regular') {
      nums.add(floor.floor)
    }
  }
  return nums
}

function seatedMemberKeys(floors: readonly TowerFloorView[]): Map<string, string> {
  // Maps "<floor>-<seat>" or "commander" -> memberId
  const map = new Map<string, string>()
  for (const floor of floors) {
    if (floor.kind === 'commander') {
      if (floor.commander) {
        map.set('commander', floor.commander.memberId)
      }
    } else {
      floor.seats.forEach((member, idx) => {
        if (member) {
          map.set(`${floor.floor}-${idx}`, member.memberId)
        }
      })
    }
  }
  return map
}

export function diffTowerFloors(
  prevFloors: readonly TowerFloorView[],
  nextFloors: readonly TowerFloorView[]
): TowerFloorDiff {
  const prevRegular = regularFloorNumbers(prevFloors)
  const nextRegular = regularFloorNumbers(nextFloors)

  const addedRegularFloors: number[] = []
  for (const floor of nextRegular) {
    if (!prevRegular.has(floor)) {
      addedRegularFloors.push(floor)
    }
  }

  const removedRegularFloors: number[] = []
  for (const floor of prevRegular) {
    if (!nextRegular.has(floor)) {
      removedRegularFloors.push(floor)
    }
  }

  const prevSeats = seatedMemberKeys(prevFloors)
  const newlySeated: NewlySeatedMember[] = []
  for (const floor of nextFloors) {
    if (floor.kind === 'commander') {
      if (floor.commander && prevSeats.get('commander') !== floor.commander.memberId) {
        newlySeated.push({
          floor: floor.floor,
          seat: 'commander',
          memberId: floor.commander.memberId
        })
      }
    } else {
      floor.seats.forEach((member, idx) => {
        if (member && prevSeats.get(`${floor.floor}-${idx}`) !== member.memberId) {
          newlySeated.push({
            floor: floor.floor,
            seat: idx as TowerSeatIndex,
            memberId: member.memberId
          })
        }
      })
    }
  }

  return { addedRegularFloors, removedRegularFloors, newlySeated }
}
