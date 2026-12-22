// Pure keyboard grid navigation, status cycling, and empty-seat helpers.
// Zero hardcoded seat counts: works identically for 0, 3, 4, 5, 6, 11, or 101+ regular members.
import type { TowerSeatIndex, TowerSeatRef } from '../../../../../shared/tower/tower-state-contract'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'
import type { TowerFloorView, TowerMemberView } from '../tower-view-contract'

export type SeatFocusTarget =
  | { kind: 'commander'; floor: number }
  | { kind: 'regular'; floor: number; seat: TowerSeatIndex }

export type ArrowDirection = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'
export type PageDirection = 'PageUp' | 'PageDown'

export function toTowerSeatIndex(index: number): TowerSeatIndex | null {
  switch (index) {
    case 0:
    case 1:
    case 2:
    case 3:
    case 4:
      return index
    default:
      return null
  }
}

export function isTowerNavigationKey(key: string): key is ArrowDirection | PageDirection {
  return (
    key === 'ArrowLeft' ||
    key === 'ArrowRight' ||
    key === 'ArrowUp' ||
    key === 'ArrowDown' ||
    key === 'PageUp' ||
    key === 'PageDown'
  )
}

const BACK_ROW: readonly TowerSeatIndex[] = [0, 1, 2]
const FRONT_ROW: readonly TowerSeatIndex[] = [3, 4]

export function seatTargetKey(target: SeatFocusTarget): string {
  return target.kind === 'commander' ? 'commander' : `${target.floor}-${target.seat}`
}

export function parseSeatTargetKey(
  key: string,
  floors: readonly TowerFloorView[]
): SeatFocusTarget | null {
  if (key === 'commander') {
    const commanderFloor = floors.find((floor) => floor.kind === 'commander')
    return commanderFloor ? { kind: 'commander', floor: commanderFloor.floor } : null
  }
  const match = /^(\d+)-([0-4])$/.exec(key)
  if (!match) {
    return null
  }
  const floorNum = Number(match[1])
  const seatNum = toTowerSeatIndex(Number(match[2]))
  if (seatNum === null) {
    return null
  }
  const floor = floors.find((entry) => entry.kind === 'regular' && entry.floor === floorNum)
  return floor ? { kind: 'regular', floor: floorNum, seat: seatNum } : null
}

function floorIndexOf(floors: readonly TowerFloorView[], floorNum: number): number {
  return floors.findIndex((entry) => entry.floor === floorNum)
}

function seatOnFloorFromColumn(
  floor: TowerFloorView,
  preferFront: boolean,
  columnHint: number
): SeatFocusTarget {
  if (floor.kind === 'commander') {
    return { kind: 'commander', floor: floor.floor }
  }
  if (preferFront) {
    const seat: TowerSeatIndex = columnHint <= 1 ? 3 : 4
    return { kind: 'regular', floor: floor.floor, seat }
  }
  const seat: TowerSeatIndex = columnHint <= 0 ? 0 : columnHint >= 2 ? 2 : 1
  return { kind: 'regular', floor: floor.floor, seat }
}

/** Moves focus within the floor grid or across adjacent floors (top-down floors array). */
export function nextSeatForArrowKey(
  floors: readonly TowerFloorView[],
  current: SeatFocusTarget,
  direction: ArrowDirection
): SeatFocusTarget | null {
  const index = floorIndexOf(floors, current.floor)
  if (index < 0) {
    return null
  }

  if (current.kind === 'commander') {
    if (direction === 'ArrowDown' && index + 1 < floors.length) {
      return seatOnFloorFromColumn(floors[index + 1], false, 1)
    }
    return current
  }

  const isBack = BACK_ROW.includes(current.seat)
  if (direction === 'ArrowLeft') {
    const row = isBack ? BACK_ROW : FRONT_ROW
    const pos = row.indexOf(current.seat)
    return { kind: 'regular', floor: current.floor, seat: row[Math.max(0, pos - 1)] }
  }
  if (direction === 'ArrowRight') {
    const row = isBack ? BACK_ROW : FRONT_ROW
    const pos = row.indexOf(current.seat)
    return {
      kind: 'regular',
      floor: current.floor,
      seat: row[Math.min(row.length - 1, pos + 1)]
    }
  }
  if (direction === 'ArrowDown') {
    if (isBack) {
      const nextSeat: TowerSeatIndex = current.seat === 2 ? 4 : 3
      return { kind: 'regular', floor: current.floor, seat: nextSeat }
    }
    if (index + 1 < floors.length) {
      const col = current.seat === 3 ? 0 : 2
      return seatOnFloorFromColumn(floors[index + 1], false, col)
    }
    return current
  }
  // ArrowUp
  if (!isBack) {
    const nextSeat: TowerSeatIndex = current.seat === 3 ? 0 : 2
    return { kind: 'regular', floor: current.floor, seat: nextSeat }
  }
  if (index - 1 >= 0) {
    const col = current.seat === 0 ? 0 : current.seat === 2 ? 2 : 1
    return seatOnFloorFromColumn(floors[index - 1], true, col)
  }
  return current
}

/** Jumps focus one floor up (PageUp) or down (PageDown) in the tower stack. */
export function nextSeatForPageKey(
  floors: readonly TowerFloorView[],
  current: SeatFocusTarget,
  direction: PageDirection
): SeatFocusTarget | null {
  const index = floorIndexOf(floors, current.floor)
  if (index < 0) {
    return null
  }
  const nextIndex = direction === 'PageUp' ? index - 1 : index + 1
  if (nextIndex < 0 || nextIndex >= floors.length) {
    return current
  }
  const targetFloor = floors[nextIndex]
  if (targetFloor.kind === 'commander') {
    return { kind: 'commander', floor: targetFloor.floor }
  }
  if (current.kind === 'commander') {
    return { kind: 'regular', floor: targetFloor.floor, seat: 1 }
  }
  return { kind: 'regular', floor: targetFloor.floor, seat: current.seat }
}

/** Cycles through members matching `status`, starting after `currentMemberId` and wrapping cleanly. */
export function findNextMemberByStatus(
  members: readonly TowerMemberView[],
  status: TowerStatus,
  currentMemberId: string | null
): TowerMemberView | null {
  const matching = members.filter((member) => member.status === status)
  if (matching.length === 0) {
    return null
  }
  if (!currentMemberId) {
    return matching[0]
  }
  const currentIdx = matching.findIndex((member) => member.memberId === currentMemberId)
  if (currentIdx === -1) {
    return matching[0]
  }
  return matching[(currentIdx + 1) % matching.length]
}

/** Lists all currently unoccupied seats on existing regular floors (never invents new floors). */
export function collectEmptySeats(floors: readonly TowerFloorView[]): readonly TowerSeatRef[] {
  const empty: TowerSeatRef[] = []
  for (const floor of floors) {
    if (floor.kind !== 'regular') {
      continue
    }
    floor.seats.forEach((member, idx) => {
      const seat = toTowerSeatIndex(idx)
      if (member === null && seat !== null) {
        empty.push({ floor: floor.floor, seat })
      }
    })
  }
  return empty
}

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  if (target.isContentEditable) {
    return true
  }
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}
