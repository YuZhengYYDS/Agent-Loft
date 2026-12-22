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

export const FLOOR_EXPANSION_DURATION_MS = 300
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

export type ContractingFloorEntry = {
  floor: TowerFloorView
  /** 'hold' commits frame 0 at full height with transition:none; 'collapse' transitions smoothly to 0px. */
  phase: 'hold' | 'collapse'
}

export type RenderedFloorItem = {
  floor: TowerFloorView
  contracting: boolean
  contractPhase: 'hold' | 'collapse' | null
}

export function seatedMemberIdsInFloors(floors: readonly TowerFloorView[]): Set<string> {
  const ids = new Set<string>()
  for (const floor of floors) {
    if (floor.kind === 'commander') {
      if (floor.commander) {
        ids.add(floor.commander.memberId)
      }
    } else {
      for (const member of floor.seats) {
        if (member) {
          ids.add(member.memberId)
        }
      }
    }
  }
  return ids
}

export function computeNextChoreographySets(
  prev: readonly TowerFloorView[],
  diff: TowerFloorDiff,
  expandingFloors: ReadonlySet<number>,
  contractingFloors: readonly ContractingFloorEntry[]
): {
  nextExpanding: ReadonlySet<number>
  nextContracting: readonly ContractingFloorEntry[]
} {
  let nextExpanding = expandingFloors
  let nextContracting = contractingFloors

  if (diff.removedRegularFloors.length > 0) {
    const addedContractions: ContractingFloorEntry[] = []
    for (const floorNum of diff.removedRegularFloors) {
      if (nextExpanding.has(floorNum)) {
        const updated = new Set(nextExpanding)
        updated.delete(floorNum)
        nextExpanding = updated
        continue
      }
      const snapshot = prev.find((f) => f.kind === 'regular' && f.floor === floorNum)
      if (snapshot) {
        addedContractions.push({ floor: snapshot, phase: 'hold' })
      }
    }
    if (addedContractions.length > 0) {
      const addedNums = new Set(addedContractions.map((c) => c.floor.floor))
      nextContracting = [
        ...nextContracting.filter((c) => !addedNums.has(c.floor.floor)),
        ...addedContractions
      ]
    }
  }

  if (diff.addedRegularFloors.length > 0) {
    const readded = new Set(diff.addedRegularFloors)
    if (nextContracting.some((c) => readded.has(c.floor.floor))) {
      nextContracting = nextContracting.filter((c) => !readded.has(c.floor.floor))
    }
    nextExpanding = new Set([...nextExpanding, ...diff.addedRegularFloors])
  }

  return { nextExpanding, nextContracting }
}

export function mergeRenderedFloors(
  floors: readonly TowerFloorView[],
  contractingFloors: readonly ContractingFloorEntry[]
): readonly RenderedFloorItem[] {
  if (contractingFloors.length === 0) {
    return floors.map((floor) => ({ floor, contracting: false, contractPhase: null }))
  }
  const commander = floors
    .filter((floor) => floor.kind === 'commander')
    .map((floor) => ({ floor, contracting: false, contractPhase: null as null }))
  const regular: RenderedFloorItem[] = [
    ...floors
      .filter((floor) => floor.kind === 'regular')
      .map((floor) => ({ floor, contracting: false, contractPhase: null as null })),
    ...contractingFloors.map((entry) => ({
      floor: entry.floor,
      contracting: true,
      contractPhase: entry.phase
    }))
  ].sort((a, b) => b.floor.floor - a.floor.floor)
  return [...commander, ...regular]
}

export function floorContainsMember(floor: TowerFloorView, memberId: string | null): boolean {
  if (!memberId) {
    return false
  }
  return floor.kind === 'commander'
    ? floor.commander?.memberId === memberId
    : floor.seats.some((member) => member?.memberId === memberId)
}

export function floorHasAnyHighlight(
  floor: TowerFloorView,
  highlighted: ReadonlySet<string>
): boolean {
  if (highlighted.size === 0) {
    return false
  }
  return floor.kind === 'commander'
    ? floor.commander !== null && highlighted.has(floor.commander.memberId)
    : floor.seats.some((member) => member !== null && highlighted.has(member.memberId))
}
