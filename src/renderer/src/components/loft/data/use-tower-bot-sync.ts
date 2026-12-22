import { useEffect, useMemo, useState } from 'react'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import { createTowerListingSync, towerMountedCounts } from './tower-listing-sync'
import {
  readTowerBotHosts,
  useTowerBotHosts,
  useTowerBotReads,
  type TowerBotHostsSnapshot
} from './use-tower-bot-hosts'

/** Tells the office about each host's bots as the catalog reads them, once per read. */
export function useTowerBotSync(bridge: TowerBridge | null, snapshot: TowerBotHostsSnapshot): void {
  // A list read before this window mounted may be older than what another window applied since.
  // Counted over every host the catalog holds, whatever the office is shown of them at the mount.
  const [mounted] = useState(() => towerMountedCounts(readTowerBotHosts()))
  // A new bridge starts from nothing applied.
  const sync = useMemo(
    () => (bridge ? createTowerListingSync(bridge, mounted) : null),
    [bridge, mounted]
  )
  useEffect(() => sync?.(snapshot), [sync, snapshot])
}

/**
 * The office's side of the bot catalog: what each host lists, one fresh read per online host at the mount,
 * and each read passed on to the office. With the Bots feature off it reads, waits for and sends nothing.
 */
export function useTowerBots(bridge: TowerBridge | null, enabled: boolean): TowerBotHostsSnapshot {
  const snapshot = useTowerBotHosts(enabled)
  useTowerBotReads(snapshot)
  useTowerBotSync(bridge, snapshot)
  return snapshot
}
