import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerBotListing, TowerState } from '../../../../../shared/tower/tower-state-contract'
import { towerBotListing } from './tower-bot-listings'
import { isTowerState } from './tower-intent-result'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

/** The wait before each retry of a complete listing the office did not take. */
export const TOWER_LISTING_RETRY_DELAYS_MS: readonly number[] = [1_000, 2_000, 4_000]

// The newest read the office took per host, kept across mounts: a remount does not make a read new.
const acceptedReads = new WeakMap<TowerBridge, Map<string, number>>()

type Pending = {
  listing: TowerBotListing
  retriesUsed: number
  inFlight: boolean
  timer: ReturnType<typeof setTimeout> | null
}

export type TowerListingSync = {
  /** The catalog as it reads now: each host's newest read goes out once, under its own read time. */
  offer: (snapshot: TowerBotHostsSnapshot) => void
  /** The tower state in hand changed: a complete listing it does not hold yet is sent again. */
  stateChanged: (state: TowerState | null) => void
  stop: () => void
}

/**
 * Sends each host's newest read once, under its own read time: the same read rendered or remounted again sends
 * nothing, a newer read of the same names is a new listing. A listing is delivered only when the office took it.
 * The newest complete one per host is kept: it goes again, read time unchanged, after each retry delay, and
 * whenever the state in hand does not hold it. An incomplete one only renames, so it is sent once.
 */
export function createTowerListingSync(bridge: TowerBridge, mountMark: number): TowerListingSync {
  const accepted = acceptedReads.get(bridge) ?? new Map<string, number>()
  acceptedReads.set(bridge, accepted)
  const complete = new Map<string, Pending>()
  const partialTried = new Map<string, number>()
  let state: TowerState | null = null
  let live = true

  const apply = (listing: TowerBotListing): Promise<boolean> =>
    new Promise<unknown>((resolve) => resolve(bridge.apply({ type: 'sync-bots', listing }))).then(
      (result) => {
        const taken =
          typeof result === 'object' &&
          result !== null &&
          'state' in result &&
          isTowerState(result.state) &&
          'error' in result &&
          result.error === null
        if (taken) {
          accepted.set(
            listing.hostId,
            Math.max(accepted.get(listing.hostId) ?? -Infinity, listing.readAt)
          )
        }
        return taken
      },
      () => false
    )

  const missing = (pending: Pending): boolean => {
    const { hostId, readAt } = pending.listing
    if (readAt > (accepted.get(hostId) ?? -Infinity)) {
      return true
    }
    // Taken once, yet the state in hand is older than it: the office lost it or was read again from before.
    const held =
      state && Object.hasOwn(state.listingReadAt, hostId) ? state.listingReadAt[hostId] : null
    return state !== null && (held === null || held < readAt)
  }

  const send = (pending: Pending): void => {
    if (!live || pending.inFlight) {
      return
    }
    if (pending.timer) {
      clearTimeout(pending.timer)
      pending.timer = null
    }
    pending.inFlight = true
    void apply(pending.listing).then((taken) => {
      pending.inFlight = false
      // A newer read of the host carries on from here.
      if (taken || !live || complete.get(pending.listing.hostId) !== pending) {
        return
      }
      if (pending.retriesUsed < TOWER_LISTING_RETRY_DELAYS_MS.length) {
        pending.timer = setTimeout(() => {
          pending.timer = null
          send(pending)
        }, TOWER_LISTING_RETRY_DELAYS_MS[pending.retriesUsed])
        pending.retriesUsed += 1
      }
    })
  }

  return {
    offer: (snapshot) => {
      for (const host of snapshot.hosts) {
        const listing = towerBotListing(host, snapshot.hydrated, mountMark)
        if (!listing) {
          continue
        }
        const { hostId, readAt } = listing
        if (!listing.complete) {
          if (
            readAt > (accepted.get(hostId) ?? -Infinity) &&
            readAt > (partialTried.get(hostId) ?? -Infinity)
          ) {
            partialTried.set(hostId, readAt)
            void apply(listing)
          }
          continue
        }
        const before = complete.get(hostId)
        if (
          before ? readAt <= before.listing.readAt : readAt <= (accepted.get(hostId) ?? -Infinity)
        ) {
          continue
        }
        if (before?.timer) {
          clearTimeout(before.timer)
        }
        const pending: Pending = { listing, retriesUsed: 0, inFlight: false, timer: null }
        complete.set(hostId, pending)
        send(pending)
      }
    },
    stateChanged: (next) => {
      state = next
      for (const pending of complete.values()) {
        if (missing(pending)) {
          pending.retriesUsed = 0
          send(pending)
        }
      }
    },
    stop: () => {
      live = false
      for (const pending of complete.values()) {
        if (pending.timer) {
          clearTimeout(pending.timer)
        }
      }
    }
  }
}
