import { isBotMascotId, type BotMascotId } from '../bot-avatar'
import { TOWER_STAND_IN_MASCOT_IDS } from './tower-person-contract'
import { fnv1a32 } from './tower-person-fallback'

const MASCOT_PREFIX = 'mascot:'

/** The character drawn for a mascot id this version does not know; the same id is always the same face. */
export function standInMascotId(unknownId: string): BotMascotId {
  return TOWER_STAND_IN_MASCOT_IDS[fnv1a32(unknownId) % TOWER_STAND_IN_MASCOT_IDS.length]
}

/** The character a stored avatar draws, if it is a mascot at all: an unknown id from a newer version gets a stand-in. */
export function avatarMascotId(avatar: string | null): BotMascotId | null {
  if (!avatar?.startsWith(MASCOT_PREFIX)) {
    return null
  }
  const id = avatar.slice(MASCOT_PREFIX.length)
  return isBotMascotId(id) ? id : standInMascotId(id)
}
