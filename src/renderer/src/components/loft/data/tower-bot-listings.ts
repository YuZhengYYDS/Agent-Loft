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
  /** readBotHostListFailed: its first read failed this session. */
  failed: boolean
  bots: readonly Bot[]
}

/** Live hosts must have answered (or failed); an offline or connecting host cannot, and shows its last known list. */
export function towerBotHostSettled(host: TowerBotHost): boolean {
  return host.state !== 'live' || host.listed || host.failed
}

/**
 * The listing to send for a host, or null when nothing was read from it this session or a live host has not
 * answered since it connected. It is complete only then: a missing bot may be retired.
 */
export function towerBotListing(host: TowerBotHost, hydrated: boolean): TowerBotListing | null {
  if (!host.listed || (host.state === 'live' && !host.answered)) {
    return null
  }
  return {
    hostId: host.hostId,
    complete: hydrated && host.state === 'live',
    bots: host.bots.map((bot) => ({ botId: bot.id, name: bot.name, createdAt: bot.createdAt }))
  }
}

export function towerListingFingerprint(listing: TowerBotListing): string {
  return JSON.stringify([
    listing.hostId,
    listing.complete,
    listing.bots.map((bot) => [bot.botId, bot.name, bot.createdAt])
  ])
}
