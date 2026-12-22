import { useEffect, useRef, useSyncExternalStore } from 'react'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { subscribeToBotCatalog } from '@/lib/bot-catalog'
import { refreshBotHost } from '@/lib/bot-host-refresh'
import {
  sharedBotHostsReadFailed,
  subscribeSharedBotHosts
} from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import {
  isBotHostListingHydrated,
  readBotHostAnswerCount,
  readBotHostAnsweredAt,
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
        host.answeredAt === other.answeredAt &&
        host.answerCount === other.answerCount &&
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
      return state
        ? [
            {
              hostId,
              state,
              listed: readBotHostListed(hostId),
              answered: readBotHostAnsweredThisConnection(hostId),
              answeredAt: readBotHostAnsweredAt(hostId),
              answerCount: readBotHostAnswerCount(hostId),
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

/**
 * Asks every online host for its bot list once per mount, a host that comes online later when it does:
 * only an answer after the mount can call a list complete, and nothing else is sure to ask for one.
 */
export function useTowerBotReads(snapshot: TowerBotHostsSnapshot): void {
  const asked = useRef(new Set<string>())
  useEffect(() => {
    for (const host of snapshot.hosts) {
      if (host.state === 'live' && !asked.current.has(host.hostId)) {
        asked.current.add(host.hostId)
        void refreshBotHost(host.hostId)
      }
    }
  }, [snapshot])
}
