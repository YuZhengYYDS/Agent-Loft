// How an Office turn reads the tower. Set by the desktop process, where the tower lives; a process
// without it (the plain-Node backend) reads nothing, so its Office turns add nothing.
import type { TowerState } from '../../shared/tower/tower-state-contract'

let reader: (() => Promise<TowerState>) | null = null

export function provideOfficeTower(read: () => Promise<TowerState>): void {
  reader = read
}

export function readOfficeTower(): Promise<TowerState | null> {
  return reader ? reader() : Promise.resolve(null)
}
