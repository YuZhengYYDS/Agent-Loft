import { useEffect, useMemo, useState } from 'react'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import { createTowerListingSync, towerMountedCounts } from './tower-listing-sync'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

/** Tells the office about each host's bots as the catalog reads them, once per read. */
export function useTowerBotSync(bridge: TowerBridge | null, snapshot: TowerBotHostsSnapshot): void {
  // A list read before this window mounted may be older than what another window applied since.
  const [mounted] = useState(() => towerMountedCounts(snapshot))
  // A new bridge starts from nothing applied.
  const sync = useMemo(
    () => (bridge ? createTowerListingSync(bridge, mounted) : null),
    [bridge, mounted]
  )
  useEffect(() => sync?.(snapshot), [sync, snapshot])
}
