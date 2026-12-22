import type { TowerIntent } from './tower-state-contract'

function blank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === ''
}

/** Returns the intent, or null when a required id or field is blank or malformed. */
export function validateTowerIntent(intent: TowerIntent): TowerIntent | null {
  if (intent.type === 'sync-bots') {
    const { hostId, readAt, bots } = intent.listing
    const badReadAt = typeof readAt !== 'number' || !Number.isFinite(readAt) || readAt <= 0
    // The whole batch is rejected on one bad entry, so a blank id can never reach the "seen" set and retire anyone.
    return blank(hostId) || badReadAt || bots.some((bot) => blank(bot.botId)) ? null : intent
  }
  if (blank(intent.requestId)) {
    return null
  }
  switch (intent.type) {
    case 'add-bot':
      return blank(intent.hostId) || blank(intent.botId) ? null : intent
    case 'add-session': {
      const { kind, hostId, worktreeId, agent, sessionKeys } = intent.source
      // More keys are added one by one with bind-session.
      return kind !== 'session' ||
        blank(hostId) ||
        blank(worktreeId) ||
        blank(agent) ||
        sessionKeys.length !== 1 ||
        blank(sessionKeys[0])
        ? null
        : intent
    }
    case 'set-commander':
      return intent.memberId !== null && blank(intent.memberId) ? null : intent
    case 'bind-session':
    case 'unbind-session':
      return blank(intent.memberId) || blank(intent.sessionKey) ? null : intent
    case 'remove':
    case 'set-role':
    case 'set-profile':
    case 'move-seat':
      return blank(intent.memberId) ? null : intent
  }
}
