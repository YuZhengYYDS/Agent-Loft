import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import { towerBotListing, towerListingIdentity } from './tower-bot-listings'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

/** Each host's answer count when the office mounted: a read after it is a read this mount made. */
export function towerMountedCounts(snapshot: TowerBotHostsSnapshot): ReadonlyMap<string, number> {
  return new Map(snapshot.hosts.map((host) => [host.hostId, host.answerCount]))
}

/**
 * Sends each host's newest read once. A repeated render of the same read sends nothing; a newer read of the
 * same names is a new listing, so the main process learns when it was read.
 */
export function createTowerListingSync(
  bridge: TowerBridge,
  mounted: ReadonlyMap<string, number>
): (snapshot: TowerBotHostsSnapshot) => void {
  const sent = new Map<string, string>()
  return (snapshot) => {
    for (const host of snapshot.hosts) {
      const listing = towerBotListing(host, snapshot.hydrated, mounted.get(host.hostId) ?? 0)
      if (!listing) {
        continue
      }
      const identity = towerListingIdentity(host, listing)
      if (sent.get(host.hostId) === identity) {
        continue
      }
      sent.set(host.hostId, identity)
      Promise.resolve(bridge.apply({ type: 'sync-bots', listing })).catch(() => {
        if (sent.get(host.hostId) === identity) {
          sent.delete(host.hostId)
        }
      })
    }
  }
}
