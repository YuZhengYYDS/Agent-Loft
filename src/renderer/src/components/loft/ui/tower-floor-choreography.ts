// Pure diff helpers for floor expansion, contraction, and newly seated arrival highlights.
import type { TowerSeatIndex } from '../../../../../shared/tower/tower-state-contract'
import type { TowerFloorView } from '../tower-view-contract'
import { toTowerSeatIndex } from './tower-navigation'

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

export const FLOOR_EXPANSION_DURATION_MS = 280
export const ARRIVAL_HIGHLIGHT_DURATION_MS = 2000

export function easeOutCubic(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress))
  return 1 - (1 - clamped) ** 3
}

export function floorStableKey(floor: Pick<TowerFloorView, 'kind' | 'floor'>): string {
  return floor.kind === 'commander' ? 'commander' : `regular-${floor.floor}`
}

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
        const seat = toTowerSeatIndex(idx)
        if (member && seat !== null && prevSeats.get(`${floor.floor}-${idx}`) !== member.memberId) {
          newlySeated.push({
            floor: floor.floor,
            seat,
            memberId: member.memberId
          })
        }
      })
    }
  }

  return { addedRegularFloors, removedRegularFloors, newlySeated }
}

export type RenderedFloorItem = {
  floor: TowerFloorView
  contracting: boolean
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

function computeNextContractingFloors(
  prev: readonly TowerFloorView[],
  diff: TowerFloorDiff,
  contractingFloors: readonly TowerFloorView[]
): readonly TowerFloorView[] {
  let next = contractingFloors

  if (diff.removedRegularFloors.length > 0) {
    const added: TowerFloorView[] = []
    for (const floorNum of diff.removedRegularFloors) {
      const snapshot = prev.find((f) => f.kind === 'regular' && f.floor === floorNum)
      if (snapshot) {
        added.push(snapshot)
      }
    }
    if (added.length > 0) {
      const addedNums = new Set(added.map((f) => f.floor))
      next = [...next.filter((f) => !addedNums.has(f.floor)), ...added]
    }
  }

  if (diff.addedRegularFloors.length > 0) {
    const readded = new Set(diff.addedRegularFloors)
    if (next.some((f) => readded.has(f.floor))) {
      next = next.filter((f) => !readded.has(f.floor))
    }
  }

  return next
}

function computeNextConstructingFloors(
  diff: TowerFloorDiff,
  constructingFloors: ReadonlySet<number>,
  prevContractingFloors: readonly TowerFloorView[]
): ReadonlySet<number> {
  if (diff.addedRegularFloors.length === 0 && diff.removedRegularFloors.length === 0) {
    return constructingFloors
  }
  const updated = new Set(constructingFloors)
  for (const floorNum of diff.removedRegularFloors) {
    updated.delete(floorNum)
  }
  const wasContracting = new Set(prevContractingFloors.map((f) => f.floor))
  for (const floorNum of diff.addedRegularFloors) {
    if (!wasContracting.has(floorNum)) {
      updated.add(floorNum)
    }
  }
  return updated
}

export function computeNextTransitionState(
  prev: readonly TowerFloorView[],
  diff: TowerFloorDiff,
  contractingFloors: readonly TowerFloorView[],
  constructingFloors: ReadonlySet<number>
): {
  nextContracting: readonly TowerFloorView[]
  nextConstructing: ReadonlySet<number>
} {
  return {
    nextContracting: computeNextContractingFloors(prev, diff, contractingFloors),
    nextConstructing: computeNextConstructingFloors(diff, constructingFloors, contractingFloors)
  }
}

export function mergeRenderedFloors(
  floors: readonly TowerFloorView[],
  contractingFloors: readonly TowerFloorView[]
): readonly RenderedFloorItem[] {
  if (contractingFloors.length === 0) {
    return floors.map((floor) => ({ floor, contracting: false }))
  }
  const commander: RenderedFloorItem[] = floors
    .filter((floor) => floor.kind === 'commander')
    .map((floor) => ({ floor, contracting: false }))
  const regular: RenderedFloorItem[] = [
    ...floors
      .filter((floor) => floor.kind === 'regular')
      .map((floor) => ({ floor, contracting: false })),
    ...contractingFloors.map((floor) => ({ floor, contracting: true }))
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
