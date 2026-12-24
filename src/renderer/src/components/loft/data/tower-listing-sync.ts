import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerBotListing, TowerState } from '../../../../../shared/tower/tower-state-contract'
import { towerBotListing } from './tower-bot-listings'
import { isTowerState } from './tower-intent-result'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

/** How often one complete listing is handed to the office before it waits for a reason to start over. */
export const TOWER_LISTING_SEND_LIMIT = 4

type InFlightListing = {
  readonly owner: symbol
  readonly readAt: number
  readonly complete: boolean
  readonly promise: Promise<boolean>
}

type SharedBridgeSync = {
  /** What the office took per host, kept across mounts: a remount does not make a read new. */
  readonly accepted: Map<string, { readAt: number; revision: number }>
  /** Active sync-bots per host across simultaneous mounts on the same bridge, preventing overlaps. */
  readonly inFlight: Map<string, InFlightListing>
  /** Newest partial readAt already sent on this bridge per host. */
  readonly partialTried: Map<string, number>
}

const sharedBridgeSyncs = new WeakMap<TowerBridge, SharedBridgeSync>()

function getSharedBridgeSync(bridge: TowerBridge): SharedBridgeSync {
  let shared = sharedBridgeSyncs.get(bridge)
  if (!shared) {
    shared = {
      accepted: new Map(),
      inFlight: new Map(),
      partialTried: new Map()
    }
    sharedBridgeSyncs.set(bridge, shared)
  }
  return shared
}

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
 * Simultaneous mounts on the same bridge share accepted and in-flight tracking so they never overlap sync-bots.
 */
export function createTowerListingSync(
  bridge: TowerBridge,
  mountMark: number,
  byOwner: () => boolean = () => false
): TowerListingSync {
  const { accepted, inFlight, partialTried } = getSharedBridgeSync(bridge)
  const owner = Symbol('tower-listing-sync')
  const complete = new Map<string, Pending>()
  let state: TowerState | null = null
  let live = true

  const acceptedAt = (hostId: string): number => accepted.get(hostId)?.readAt ?? -Infinity

  const apply = (listing: TowerBotListing): Promise<boolean> => {
    const { hostId, readAt, complete: isComplete } = listing
    const promise = new Promise<unknown>((resolve) =>
      resolve(bridge.apply({ type: 'sync-bots', listing, ...(byOwner() ? { byOwner: true } : {}) }))
    )
      .then(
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
          if (readAt >= acceptedAt(hostId)) {
            accepted.set(hostId, {
              readAt,
              revision: result.state.revision
            })
          }
          return true
        },
        () => false
      )
      .finally(() => {
        if (inFlight.get(hostId)?.promise === promise) {
          inFlight.delete(hostId)
        }
      })
    inFlight.set(hostId, { owner, readAt, complete: isComplete, promise })
    return promise
  }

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
    const { hostId, readAt } = pending.listing
    const active = inFlight.get(hostId)
    if (active && active.owner !== owner) {
      pending.inFlight = true
      const coveredByActive = active.complete && active.readAt >= readAt
      if (!coveredByActive) {
        pending.again = true
      }
      void active.promise.then((taken) => {
        pending.inFlight = false
        if (!live || complete.get(hostId) !== pending) {
          return
        }
        if (taken && !missing(pending)) {
          pending.again = false
          return
        }
        if (!coveredByActive || pending.again) {
          send(pending)
        }
      })
      return
    }
    if (!missing(pending)) {
      return
    }
    pending.sends += 1
    pending.inFlight = true
    pending.again = false
    void apply(pending.listing).then((taken) => {
      pending.inFlight = false
      // A newer read of the host carries on from here.
      if (!taken && pending.again && complete.get(hostId) === pending) {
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
        const active = inFlight.get(hostId)
        const newestComplete = Math.max(
          acceptedAt(hostId),
          complete.get(hostId)?.listing.readAt ?? -Infinity
        )
        const newest = listing.complete
          ? newestComplete
          : Math.max(newestComplete, partialTried.get(hostId) ?? -Infinity)
        // Sent no later than a read already handed over: its answer came late and says nothing newer.
        if (readAt <= newest) {
          continue
        }
        if (!listing.complete) {
          if (active && active.owner !== owner && active.readAt >= readAt) {
            continue
          }
          partialTried.set(hostId, readAt)
          if (active && active.owner !== owner) {
            void active.promise.then(() => {
              if (
                live &&
                readAt > acceptedAt(hostId) &&
                !inFlight.has(hostId) &&
                (complete.get(hostId)?.listing.readAt ?? -Infinity) < readAt
              ) {
                void apply(listing)
              }
            })
          } else {
            void apply(listing)
          }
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
