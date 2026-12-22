import { isBotMascotId, type BotMascotId } from '../bot-avatar'
import { TOWER_STAND_IN_MASCOT_IDS } from './tower-person-contract'

const FNV_OFFSET_BASIS = 2166136261
const FNV_PRIME = 16777619

export function fnv1a32(text: string): number {
  let hash = FNV_OFFSET_BASIS
  for (const byte of new TextEncoder().encode(text)) {
    hash = Math.imul(hash ^ byte, FNV_PRIME) >>> 0
  }
  return hash
}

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
