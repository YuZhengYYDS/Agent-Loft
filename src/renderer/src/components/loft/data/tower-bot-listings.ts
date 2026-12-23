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
  /** botHostLinkReadLanded: the send number of the read this list came from; null when no read of this window did. */
  readSent: number | null
  /** When (ms) that read was sent, which is how old the list is; the answer's arrival says nothing. */
  readSentAt: number | null
  /** readBotHostListFailed: its first read failed this session. */
  failed: boolean
  bots: readonly Bot[]
}

/** Live hosts must have answered (or failed); an offline or connecting host cannot, and shows its last known list. */
export function towerBotHostSettled(host: TowerBotHost): boolean {
  return host.state !== 'live' || host.listed || host.failed
}

/** Whether nothing the office shows is still being read: the host directory, then every live host's list. */
export function towerBotHostsSettled(snapshot: {
  hydrated: boolean
  hosts: readonly TowerBotHost[]
}): boolean {
  return snapshot.hydrated && snapshot.hosts.every(towerBotHostSettled)
}

/**
 * The listing to send for a host, or null when this window has not read it, or a live host has not answered
 * since it connected. It is complete only for a live host whose list came from a read sent after this office
 * mounted (`mountMark` being botHostLinkReadMark at the mount): a read sent earlier may answer late with a list
 * older than what another window applied since, and a cache is no evidence that a bot is gone.
 */
export function towerBotListing(
  host: TowerBotHost,
  hydrated: boolean,
  mountMark: number
): TowerBotListing | null {
  // Until the directory is read a list could still turn out complete, and a read is spent once sent.
  if (
    !hydrated ||
    !host.listed ||
    host.readSentAt === null ||
    (host.state === 'live' && !host.answered)
  ) {
    return null
  }
  return {
    hostId: host.hostId,
    complete: host.state === 'live' && host.readSent !== null && host.readSent > mountMark,
    readAt: host.readSentAt,
    bots: host.bots.map((bot) => ({ botId: bot.id, name: bot.name, createdAt: bot.createdAt }))
  }
}
