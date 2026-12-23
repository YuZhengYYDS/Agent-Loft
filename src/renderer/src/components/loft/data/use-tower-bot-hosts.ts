import { useEffect, useRef, useSyncExternalStore } from 'react'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { subscribeToBotCatalog } from '@/lib/bot-catalog'
import { refreshBotHost } from '@/lib/bot-host-refresh'
import {
  botHostLinkReadLanded,
  botHostLinkReadSince,
  subscribeToBotHostLinkReads
} from '@/lib/bot-host-link-read'
import {
  sharedBotHostsReadFailed,
  subscribeSharedBotHosts
} from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import {
  isBotHostListingHydrated,
  readBotHostAnsweredThisConnection,
  readBotHostIds,
  readBotHostListed,
  readBotHostListFailed,
  readBotHostState,
  readHostBots,
  subscribeToBotHostAnswers
} from '@/lib/bot-catalog-snapshot'
import type { TowerBotHost } from './tower-bot-listings'

export type TowerBotHostsSnapshot = {
  /** The host directory has been read, or could not be and this computer stands alone. */
  hydrated: boolean
  hosts: readonly TowerBotHost[]
}

/** The Bots feature is off: no host is listed and nothing is waited for. */
export const NO_TOWER_BOT_HOSTS: TowerBotHostsSnapshot = { hydrated: true, hosts: [] }

let cached: TowerBotHostsSnapshot | null = null
let cachedView: TowerBotHostsSnapshot | null = null

function same(a: TowerBotHostsSnapshot, b: TowerBotHostsSnapshot): boolean {
  return (
    a.hydrated === b.hydrated &&
    a.hosts.length === b.hosts.length &&
    a.hosts.every((host, index) => {
      const other = b.hosts[index]
      return (
        host.hostId === other.hostId &&
        host.state === other.state &&
        host.listed === other.listed &&
        host.answered === other.answered &&
        host.readSentAt === other.readSentAt &&
        host.readSent === other.readSent &&
        host.failed === other.failed &&
        host.bots === other.bots
      )
    })
  )
}

/**
 * What the office goes by: with the directory unreadable, this computer only and nothing more to wait for;
 * the other hosts join when a later read of the directory succeeds.
 */
export function towerBotHostsView(
  all: TowerBotHostsSnapshot,
  directoryFailed: boolean
): TowerBotHostsSnapshot {
  return all.hydrated || !directoryFailed
    ? all
    : {
        hydrated: true,
        hosts: all.hosts.filter((host) => host.hostId === LOCAL_EXECUTION_HOST_ID)
      }
}

function readTowerBotHostsView(): TowerBotHostsSnapshot {
  const value = towerBotHostsView(readTowerBotHosts(), sharedBotHostsReadFailed())
  if (cachedView && same(cachedView, value)) {
    return cachedView
  }
  cachedView = value
  return value
}

// One object per real change, so the store snapshot stays stable between catalog notices.
export function readTowerBotHosts(): TowerBotHostsSnapshot {
  const value: TowerBotHostsSnapshot = {
    hydrated: isBotHostListingHydrated(),
    hosts: readBotHostIds().flatMap((hostId) => {
      const state = readBotHostState(hostId)
      const read = botHostLinkReadLanded(hostId)
      return state
        ? [
            {
              hostId,
              state,
              listed: readBotHostListed(hostId),
              answered: readBotHostAnsweredThisConnection(hostId),
              readSent: read?.sent ?? null,
              readSentAt: read?.sentAt ?? null,
              failed: readBotHostListFailed(hostId),
              bots: readHostBots(hostId)
            }
          ]
        : []
    })
  }
  if (cached && same(cached, value)) {
    return cached
  }
  cached = value
  return value
}

function subscribeToTowerBotHosts(listener: () => void): () => void {
  const stops = [
    // Loads the catalog, so a host's later changes are re-read whatever else is on screen.
    subscribeToBotCatalog(listener),
    subscribeToBotHostAnswers(listener),
    // A read's ticket is noted just after its list is published.
    subscribeToBotHostLinkReads(listener),
    subscribeSharedBotHosts(listener)
  ]
  return () => stops.forEach((stop) => stop())
}

const subscribeToNothing = (): (() => void) => () => {}
const readNoTowerBotHosts = (): TowerBotHostsSnapshot => NO_TOWER_BOT_HOSTS

/**
 * Every listed host's bots and how far each has been read, one stable object per catalog change.
 * With the Bots feature off nothing is read or waited for.
 */
export function useTowerBotHosts(enabled = true): TowerBotHostsSnapshot {
  const read = enabled ? readTowerBotHostsView : readNoTowerBotHosts
  return useSyncExternalStore(enabled ? subscribeToTowerBotHosts : subscribeToNothing, read, read)
}

/** The wait before each retry of a host's read that did not land. */
export const TOWER_BOT_READ_RETRY_DELAYS_MS: readonly number[] = [1_000, 2_000, 4_000]

type TowerBotReads = {
  mountMark: number
  live: boolean
  timers: Set<ReturnType<typeof setTimeout>>
}

/** Reads the host, and again after each delay while no read sent since the mount has landed. */
function readTowerBotHost(reads: TowerBotReads, hostId: ExecutionHostId, retriesUsed = 0): void {
  void refreshBotHost(hostId).then(() => {
    if (
      !reads.live ||
      botHostLinkReadSince(hostId, reads.mountMark) ||
      readBotHostState(hostId) !== 'live' ||
      retriesUsed >= TOWER_BOT_READ_RETRY_DELAYS_MS.length
    ) {
      return
    }
    const timer = setTimeout(() => {
      reads.timers.delete(timer)
      // Whatever read the host since (its own change, say) has done this one's work.
      if (reads.live && !botHostLinkReadSince(hostId, reads.mountMark)) {
        readTowerBotHost(reads, hostId, retriesUsed + 1)
      }
    }, TOWER_BOT_READ_RETRY_DELAYS_MS[retriesUsed])
    reads.timers.add(timer)
  })
}

/**
 * Asks every online host for its bot list once per mount, a host that comes online later when it does:
 * only a read sent after the mount (`mountMark`) can call a list complete, and nothing else is sure to send one.
 * A read that does not land is asked again after each delay, then left to the host's next change.
 */
export function useTowerBotReads(
  snapshot: TowerBotHostsSnapshot,
  mountMark: number,
  canRead?: () => boolean
): void {
  const asked = useRef(new Set<string>())
  const reads = useRef<TowerBotReads>({ mountMark, live: false, timers: new Set() })
  useEffect(() => {
    const own = reads.current
    own.live = true
    return () => {
      own.live = false
      own.timers.forEach((timer) => clearTimeout(timer))
      own.timers.clear()
    }
  }, [])
  useEffect(() => {
    if (canRead && !canRead()) {
      return
    }
    for (const host of snapshot.hosts) {
      if (host.state === 'live' && !asked.current.has(host.hostId)) {
        asked.current.add(host.hostId)
        readTowerBotHost(reads.current, host.hostId)
      }
    }
  }, [snapshot, canRead])
}
