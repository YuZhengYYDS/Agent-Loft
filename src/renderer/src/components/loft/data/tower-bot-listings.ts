import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotHostState } from '@/lib/bot-catalog-snapshot'
import type { TowerBotListing } from '../../../../../shared/tower/tower-state-contract'

/** One host's bots as the catalog holds them, with how far they have been read. */
export type TowerBotHost = {
  hostId: ExecutionHostId
  state: BotHostState
  /** readBotHostListed: the host answered its list this session, so a bot missing from it is gone. */
  listed: boolean
  /** readBotHostAnsweredThisConnection: the answer came after the host last went live, not from a kept list. */
  answered: boolean
  /** readBotHostAnsweredAt: when this window read the list from the host (ms); null before it has. */
  answeredAt: number | null
  /** readBotHostAnswerCount: which read `answeredAt` belongs to. */
  answerCount: number
  /** readBotHostListFailed: its first read failed this session. */
  failed: boolean
  bots: readonly Bot[]
}

/** Live hosts must have answered (or failed); an offline or connecting host cannot, and shows its last known list. */
export function towerBotHostSettled(host: TowerBotHost): boolean {
  return host.state !== 'live' || host.listed || host.failed
}

/**
 * The listing to send for a host, or null when this window has not read it, or a live host has not answered
 * since it connected. It is complete only for a live host that answered after this window mounted (by count,
 * `mountedCount` being the host's answers at the mount): what an earlier window or a cache says is no
 * evidence that a bot is gone.
 */
export function towerBotListing(
  host: TowerBotHost,
  hydrated: boolean,
  mountedCount: number
): TowerBotListing | null {
  if (!host.listed || host.answeredAt === null || (host.state === 'live' && !host.answered)) {
    return null
  }
  return {
    hostId: host.hostId,
    complete: hydrated && host.state === 'live' && host.answerCount > mountedCount,
    readAt: host.answeredAt,
    bots: host.bots.map((bot) => ({ botId: bot.id, name: bot.name, createdAt: bot.createdAt }))
  }
}

/** A listing is its read, not its names: the same read seen again is the same listing, a new read of the same names is not. */
export function towerListingIdentity(host: TowerBotHost, listing: TowerBotListing): string {
  return JSON.stringify([listing.hostId, listing.complete, listing.readAt, host.answerCount])
}
