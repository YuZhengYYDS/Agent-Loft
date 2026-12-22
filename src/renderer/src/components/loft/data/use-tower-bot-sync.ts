import { useEffect, useRef, useState } from 'react'
import { botHostLinkReadMark } from '@/lib/bot-host-link-read'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerState } from '../../../../../shared/tower/tower-state-contract'
import { createTowerListingSync, type TowerListingSync } from './tower-listing-sync'
import {
  useTowerBotHosts,
  useTowerBotReads,
  type TowerBotHostsSnapshot
} from './use-tower-bot-hosts'

/** The tower state as the office holds it, and how often the owner asked to read it again. */
export type TowerStateInHand = { state: TowerState | null; retries: number }

/**
 * Tells the office about each host's bots as the catalog reads them, once per read, and again when the state
 * in hand shows the office does not hold a complete one. `mountMark` is botHostLinkReadMark at the mount.
 */
export function useTowerBotSync(
  bridge: TowerBridge | null,
  snapshot: TowerBotHostsSnapshot,
  mountMark: number,
  { state, retries }: TowerStateInHand
): void {
  const sync = useRef<TowerListingSync | null>(null)
  useEffect(() => {
    if (!bridge) {
      return undefined
    }
    // A new bridge starts from nothing pending; what it took before is remembered with it.
    const created = createTowerListingSync(bridge, mountMark)
    sync.current = created
    return () => {
      created.stop()
      sync.current = null
    }
  }, [bridge, mountMark])
  // After the effect above, so a new sync hears the state before it is offered a listing.
  useEffect(() => sync.current?.stateChanged(state), [bridge, mountMark, state])
  useEffect(() => sync.current?.offer(snapshot), [bridge, mountMark, snapshot])
  const retriesSeen = useRef(retries)
  useEffect(() => {
    if (retriesSeen.current !== retries) {
      retriesSeen.current = retries
      sync.current?.retried()
    }
  }, [retries])
}

/**
 * The office's side of the bot catalog: what each host lists, one fresh read per online host at the mount,
 * and each read passed on to the office. With the Bots feature off it reads, waits for and sends nothing.
 */
export function useTowerBots(
  bridge: TowerBridge | null,
  enabled: boolean,
  inHand: TowerStateInHand
): TowerBotHostsSnapshot {
  // Only a read sent after this is one the office asked for or saw sent.
  const [mountMark] = useState(botHostLinkReadMark)
  const snapshot = useTowerBotHosts(enabled)
  useTowerBotReads(snapshot, mountMark)
  useTowerBotSync(enabled ? bridge : null, snapshot, mountMark, inHand)
  return snapshot
}
