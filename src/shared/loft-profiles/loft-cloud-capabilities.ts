import type { LoftCloudTeamPolicy } from './loft-cloud-team-policy'

export type LoftCloudCapabilityFlags = Record<string, boolean>

export type LoftCloudCapabilities = {
  flags: LoftCloudCapabilityFlags
  refreshedAt: number
  refreshedAtSource?: 'server' | 'fallback'
  receivedAt?: number
  teamPolicy?: LoftCloudTeamPolicy
  /** The web console's https origin, as auth advertises it (its ticket URLs land there). */
  consoleOrigin?: string
}

/**
 * The Relay one-link rollout, resolved per account by Agent Loft Cloud (permille plus an account
 * allowlist on the server); absent means off.
 */
export const LOFT_CLOUD_RELAY_ONE_LINK_FLAG = 'relay.oneLink'

/** Sharing agents with teammates, resolved per account by Agent Loft Cloud; absent means off. */
export const LOFT_CLOUD_TEAM_SHARING_FLAG = 'bots.teamSharing'

/** Feishu/Lark connector off switch: on when absent, off for an account Agent Loft Cloud sends false to. */
export const LOFT_CLOUD_LARK_CONNECTOR_FLAG = 'bots.larkConnector'

/** Telegram connector off switch: on when absent, off for an account Agent Loft Cloud sends false to. */
export const LOFT_CLOUD_TELEGRAM_CONNECTOR_FLAG = 'bots.telegramConnector'
