import { isBotMascotId, parseBotAvatar, type BotMascotId } from '../bot-avatar'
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
  const own = knownMascotId(input.avatar) ?? knownMascotId(input.generatedOverMascot)
  if (own) {
    return own
  }
  const pool = TOWER_STAND_IN_MASCOT_IDS
  return pool[fnv1a32(input.memberId) % pool.length]
}
