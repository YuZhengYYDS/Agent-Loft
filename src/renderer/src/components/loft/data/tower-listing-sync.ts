import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import { towerBotListing } from './tower-bot-listings'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

/** Each host's answer count when the office mounted: a read after it is a read this mount made. */
export function towerMountedCounts(snapshot: TowerBotHostsSnapshot): ReadonlyMap<string, number> {
  return new Map(snapshot.hosts.map((host) => [host.hostId, host.answerCount]))
}

// The newest read sent per host, kept across mounts: a remount does not make a read new.
const sentReads = new WeakMap<TowerBridge, Map<string, number>>()

/**
 * Sends each host's newest read once, under its own read time: the same read rendered or remounted again sends
 * nothing, a newer read of the same names is a new listing.
 */
export function createTowerListingSync(
  bridge: TowerBridge,
  mounted: ReadonlyMap<string, number>
): (snapshot: TowerBotHostsSnapshot) => void {
  const sent = sentReads.get(bridge) ?? new Map<string, number>()
  sentReads.set(bridge, sent)
  return (snapshot) => {
    for (const host of snapshot.hosts) {
      const listing = towerBotListing(host, snapshot.hydrated, mounted.get(host.hostId) ?? 0)
      if (!listing) {
        continue
      }
      const before = sent.get(host.hostId)
      if (before !== undefined && listing.readAt <= before) {
        continue
      }
      sent.set(host.hostId, listing.readAt)
      Promise.resolve(bridge.apply({ type: 'sync-bots', listing })).catch(() => {
        if (sent.get(host.hostId) === listing.readAt) {
          if (before === undefined) {
            sent.delete(host.hostId)
          } else {
            sent.set(host.hostId, before)
          }
        }
      })
    }
  }
}
