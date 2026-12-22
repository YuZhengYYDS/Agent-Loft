import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerBotListing, TowerState } from '../../../../../shared/tower/tower-state-contract'
import { towerBotListing } from './tower-bot-listings'
import { isTowerState } from './tower-intent-result'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

/** How often one complete listing is handed to the office before it waits for a reason to start over. */
export const TOWER_LISTING_SEND_LIMIT = 4

// What the office took per host, kept across mounts: a remount does not make a read new.
const acceptedReads = new WeakMap<TowerBridge, Map<string, { readAt: number; revision: number }>>()

type Pending = {
  listing: TowerBotListing
  sends: number
  inFlight: boolean
  /** Asked for while a send was out: goes again if that one is not taken. */
  again: boolean
}

export type TowerListingSync = {
  /** The catalog as it reads now: each host's newest read goes out once, under the time it was sent. */
  offer: (snapshot: TowerBotHostsSnapshot) => void
  /**
   * The tower state in hand: a complete listing it does not hold is sent again, counted against the limit.
   * A state after none (it became readable) starts the count over.
   */
  stateChanged: (state: TowerState | null) => void
  /** The owner asked for the state again: the count starts over and what is missing is sent. */
  retried: () => void
  stop: () => void
}

/**
 * Sends each host's newest read once, under the time that read was sent: the same read rendered or remounted
 * again sends nothing, and a read sent earlier that answers later is dropped. A listing is delivered only when
 * the office took it. The newest complete one per host is kept and goes again, unchanged, when the state in
 * hand does not hold it, at most TOWER_LISTING_SEND_LIMIT times; the count starts over only for a newer listing,
 * a state that became readable, or the owner's retry. An incomplete one only renames, so it is sent once.
 */
export function createTowerListingSync(bridge: TowerBridge, mountMark: number): TowerListingSync {
  const accepted =
    acceptedReads.get(bridge) ?? new Map<string, { readAt: number; revision: number }>()
  acceptedReads.set(bridge, accepted)
  const complete = new Map<string, Pending>()
  const partialTried = new Map<string, number>()
  let state: TowerState | null = null
  let live = true

  const acceptedAt = (hostId: string): number => accepted.get(hostId)?.readAt ?? -Infinity

  const apply = (listing: TowerBotListing): Promise<boolean> =>
    new Promise<unknown>((resolve) => resolve(bridge.apply({ type: 'sync-bots', listing }))).then(
      (result) => {
        if (
          typeof result !== 'object' ||
          result === null ||
          !('state' in result) ||
          !isTowerState(result.state) ||
          !('error' in result) ||
          result.error !== null
        ) {
          return false
        }
        if (listing.readAt >= acceptedAt(listing.hostId)) {
          accepted.set(listing.hostId, {
            readAt: listing.readAt,
            revision: result.state.revision
          })
        }
        return true
      },
      () => false
    )

  const missing = (pending: Pending): boolean => {
    const { hostId, readAt } = pending.listing
    const took = accepted.get(hostId)
    if (!took || readAt > took.readAt) {
      return true
    }
    // Taken once, yet a state at least as new as that answer is older than it: the office lost it.
    if (!state || state.revision < took.revision) {
      return false
    }
    const held = Object.hasOwn(state.listingReadAt, hostId) ? state.listingReadAt[hostId] : null
    return held === null || held < readAt
  }

  const send = (pending: Pending): void => {
    if (!live || pending.sends >= TOWER_LISTING_SEND_LIMIT) {
      return
    }
    if (pending.inFlight) {
      pending.again = true
      return
    }
    pending.sends += 1
    pending.inFlight = true
    pending.again = false
    void apply(pending.listing).then((taken) => {
      pending.inFlight = false
      // A newer read of the host carries on from here.
      if (!taken && pending.again && complete.get(pending.listing.hostId) === pending) {
        send(pending)
      }
    })
  }

  const restart = (): void => {
    for (const pending of complete.values()) {
      pending.sends = 0
      if (missing(pending)) {
        send(pending)
      }
    }
  }

  return {
    offer: (snapshot) => {
      for (const host of snapshot.hosts) {
        const listing = towerBotListing(host, snapshot.hydrated, mountMark)
        if (!listing) {
          continue
        }
        const { hostId, readAt } = listing
        const newest = Math.max(
          acceptedAt(hostId),
          partialTried.get(hostId) ?? -Infinity,
          complete.get(hostId)?.listing.readAt ?? -Infinity
        )
        // Sent no later than a read already handed over: its answer came late and says nothing newer.
        if (readAt <= newest) {
          continue
        }
        if (!listing.complete) {
          partialTried.set(hostId, readAt)
          void apply(listing)
          continue
        }
        const pending: Pending = { listing, sends: 0, inFlight: false, again: false }
        complete.set(hostId, pending)
        send(pending)
      }
    },
    stateChanged: (next) => {
      const becameReadable = state === null && next !== null
      state = next
      if (becameReadable) {
        restart()
        return
      }
      for (const pending of complete.values()) {
        if (missing(pending)) {
          send(pending)
        }
      }
    },
    retried: restart,
    stop: () => {
      live = false
    }
  }
}
