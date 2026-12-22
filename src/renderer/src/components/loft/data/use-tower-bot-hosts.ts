import { useSyncExternalStore } from 'react'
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
  subscribeToBotChanges,
  subscribeToBotHostAnswers
} from '@/lib/bot-catalog-snapshot'
import type { TowerBotHost } from './tower-bot-listings'

export type TowerBotHostsSnapshot = {
  /** isBotHostListingHydrated: the host catalog itself has been read. */
  hydrated: boolean
  hosts: readonly TowerBotHost[]
}

let cached: TowerBotHostsSnapshot | null = null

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
  const stops = [subscribeToBotChanges(listener), subscribeToBotHostAnswers(listener)]
  return () => stops.forEach((stop) => stop())
}

/** Every listed host's bots and how far each has been read, one stable object per catalog change. */
export function useTowerBotHosts(): TowerBotHostsSnapshot {
  return useSyncExternalStore(subscribeToTowerBotHosts, readTowerBotHosts, readTowerBotHosts)
}
