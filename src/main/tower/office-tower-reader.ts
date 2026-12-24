// How an Office turn reads the tower. Set by the desktop process, where the tower lives; a process
// without it (the plain-Node backend) reads nothing, so its Office turns add nothing.
import type { TowerState } from '../../shared/tower/tower-state-contract'

type OfficeTower = { getState(): TowerState; startedFromFallback(): boolean }

let reader: (() => Promise<OfficeTower>) | null = null

export function provideOfficeTower(read: () => Promise<OfficeTower>): void {
  reader = read
}

/** Null without a tower, and while it still holds the empty state an unreadable file gave: that
 *  is not the office. */
export async function readOfficeTower(): Promise<TowerState | null> {
  const tower = reader ? await reader() : null
  return tower && !tower.startedFromFallback() ? tower.getState() : null
}
