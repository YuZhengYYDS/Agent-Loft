import { useEffect, useRef, useState } from 'react'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import { towerBotListing, towerListingFingerprint } from './tower-bot-listings'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

/**
 * Tells the office about each host's bots as the catalog reads them. Nothing is debounced: a listing is
 * skipped only when the same one was already applied, and the main process makes repeats harmless.
 */
export function useTowerBotSync(bridge: TowerBridge | null, snapshot: TowerBotHostsSnapshot): void {
  const sentRef = useRef(new Map<string, string>())
  // A list read before this window mounted may be older than what another window applied since.
  const [mountedAt] = useState(() => Date.now())
  // A new bridge starts from nothing applied.
  useEffect(() => sentRef.current.clear(), [bridge])
  useEffect(() => {
    const sent = sentRef.current
    if (!bridge) {
      return
    }
    for (const host of snapshot.hosts) {
      const listing = towerBotListing(host, snapshot.hydrated, mountedAt)
      if (!listing) {
        continue
      }
      const fingerprint = towerListingFingerprint(listing)
      if (sent.get(host.hostId) === fingerprint) {
        continue
      }
      sent.set(host.hostId, fingerprint)
      Promise.resolve(bridge.apply({ type: 'sync-bots', listing })).catch(() => {
        if (sent.get(host.hostId) === fingerprint) {
          sent.delete(host.hostId)
        }
      })
    }
  }, [bridge, snapshot, mountedAt])
}
