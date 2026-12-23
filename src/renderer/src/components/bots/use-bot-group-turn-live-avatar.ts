import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { readHostBots, subscribeToBotChanges } from '@/lib/bot-catalog-snapshot'
import { botRefKey } from '@/lib/bot-hosts'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroupTurn } from '../../../../shared/bots/bot-group'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'

type LiveAvatarFields = Pick<Bot, 'avatar' | 'avatarColor' | 'avatarOutfit'>

export type LiveBotTurnAvatar = {
  hostId: ExecutionHostId
  id: string
  name: string
  avatar: Bot['avatar']
  avatarColor: Bot['avatarColor']
  avatarOutfit: Bot['avatarOutfit']
}

// Indexed per published host-bot snapshot so 200+ turns do O(1) lookup per catalog update.
const hostBotsIndexCache = new WeakMap<readonly Bot[], Map<string, Bot>>()
// Cached per Bot reference so unchanged bots return the same primitive key without reallocating.
const avatarKeyCache = new WeakMap<Bot, string>()

function indexHostBots(bots: readonly Bot[]): Map<string, Bot> {
  let index = hostBotsIndexCache.get(bots)
  if (!index) {
    index = new Map()
    for (const bot of bots) {
      const key = botRefKey(bot)
      if (!index.has(key)) {
        index.set(key, bot)
      }
    }
    hostBotsIndexCache.set(bots, index)
  }
  return index
}

function encodePart(value: string | null | undefined): string {
  return value == null ? '-' : `+${value.length}:${value}`
}

function readPart(encoded: string, offset: number): { value: string | null; next: number } {
  if (encoded[offset] === '-') {
    return { value: null, next: offset + 1 }
  }
  const colon = encoded.indexOf(':', offset + 1)
  const length = Number(encoded.slice(offset + 1, colon))
  const start = colon + 1
  return { value: encoded.slice(start, start + length), next: start + length }
}

function avatarKeyOf(bot: Bot): string {
  let key = avatarKeyCache.get(bot)
  if (key === undefined) {
    key =
      encodePart(bot.avatar) +
      encodePart(bot.avatarColor ?? null) +
      encodePart(bot.avatarOutfit ?? null)
    avatarKeyCache.set(bot, key)
  }
  return key
}

function decodeLiveBotAvatarKey(encoded: string): LiveAvatarFields {
  const avatar = readPart(encoded, 0)
  const avatarColor = readPart(encoded, avatar.next)
  const avatarOutfit = readPart(encoded, avatarColor.next)
  return {
    avatar: avatar.value,
    avatarColor: avatarColor.value,
    avatarOutfit: avatarOutfit.value
  }
}

/** Canonical primitive key for a bot's current avatar fields on `hostId`, or null when absent. */
export function readLiveBotAvatarKey(hostId: ExecutionHostId, botId: string): string | null {
  const bots = readHostBots(hostId)
  if (bots.length === 0) {
    return null
  }
  const live = indexHostBots(bots).get(botRefKey({ hostId, id: botId }))
  return live ? avatarKeyOf(live) : null
}

/**
 * Resolves the live avatar fields for a group turn's bot when `(hostId, botId)` exists in the
 * current bot catalog, otherwise falls back to the stored turn snapshot. Always preserves the
 * stored `turn.botName` and subscribes via a primitive key so unrelated bot updates or non-avatar
 * edits trigger zero re-renders.
 */
export function useLiveBotTurnAvatar(
  hostId: ExecutionHostId,
  turn: Pick<BotGroupTurn, 'botId' | 'botName' | 'avatar' | 'avatarColor' | 'avatarOutfit'>
): LiveBotTurnAvatar {
  const readKey = useCallback(() => readLiveBotAvatarKey(hostId, turn.botId), [hostId, turn.botId])
  const liveKey = useSyncExternalStore(subscribeToBotChanges, readKey, readKey)
  return useMemo(() => {
    const resolved =
      liveKey === null
        ? {
            avatar: turn.avatar,
            avatarColor: turn.avatarColor,
            avatarOutfit: turn.avatarOutfit
          }
        : decodeLiveBotAvatarKey(liveKey)
    return {
      hostId,
      id: turn.botId,
      name: turn.botName,
      avatar: resolved.avatar,
      avatarColor: resolved.avatarColor,
      avatarOutfit: resolved.avatarOutfit
    }
  }, [liveKey, hostId, turn.botId, turn.botName, turn.avatar, turn.avatarColor, turn.avatarOutfit])
}
