import type { TowerIntent } from './tower-state-contract'

function blank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === ''
}

/** Returns the intent with request-scoped lists cleaned (duplicate session keys dropped), or null when a required id is blank. */
export function validateTowerIntent(intent: TowerIntent): TowerIntent | null {
  if (intent.type === 'sync-bots') {
    const { hostId, readAt } = intent.listing
    return blank(hostId) || !Number.isFinite(readAt) || readAt <= 0 ? null : intent
  }
  if (blank(intent.requestId)) {
    return null
  }
  switch (intent.type) {
    case 'add-bot':
      return blank(intent.hostId) || blank(intent.botId) ? null : intent
    case 'add-session': {
      const keys = intent.source.sessionKeys
      if (
        intent.source.kind !== 'session' ||
        blank(intent.source.hostId) ||
        keys.length === 0 ||
        keys.some(blank)
      ) {
        return null
      }
      return { ...intent, source: { ...intent.source, sessionKeys: [...new Set(keys)] } }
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
