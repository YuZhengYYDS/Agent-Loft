import { isBotMascotId, parseBotAvatar, type BotMascotId } from '../bot-avatar'
import { TOWER_STAND_IN_MASCOT_IDS } from './tower-person-contract'
import { avatarMascotId, fnv1a32 } from './tower-stand-in-mascot'

function knownMascotId(value: string | null | undefined): BotMascotId | null {
  if (!value) {
    return null
  }
  if (isBotMascotId(value)) {
    return value
  }
  const parsed = parseBotAvatar(value)
  return parsed?.kind === 'mascot' ? parsed.id : null
}

export function towerPersonMascotId(input: {
  avatar: string | null
  generatedOverMascot?: string | null
  memberId: string
}): BotMascotId {
  const own =
    avatarMascotId(input.avatar) ??
    knownMascotId(input.avatar) ??
    knownMascotId(input.generatedOverMascot)
  if (own) {
    return own
  }
  const pool = TOWER_STAND_IN_MASCOT_IDS
  return pool[fnv1a32(input.memberId) % pool.length]
}
