// The look a new bot gets when nobody chose one, and what "looks like another bot" means.
import { PICKABLE_BOT_MASCOT_IDS, type BotMascotId } from '../bot-avatar'
import { avatarMascotId } from '../tower/tower-stand-in-mascot'
import { BOT_AVATAR_COLORS, DEFAULT_BOT_AVATAR_COLOR } from './bot-avatar-color'
import { BOT_AVATAR_OUTFITS, wornBotOutfit, type BotAvatarOutfit } from './bot-avatar-outfit'

/** What a bot stores of its look. */
export type BotLook = {
  avatar: string | null
  avatarColor?: string | null
  avatarOutfit?: string | null
}

/** A null color is the mascot's own sky blue; a null outfit is none. */
export type DefaultBotLook = {
  mascot: BotMascotId
  color: string | null
  outfit: BotAvatarOutfit | null
}

/** The color and outfit whoever creates the bot already chose; a draw keeps them. */
export type ChosenBotLook = { color?: string; outfit?: string }

const lookKey = (mascot: BotMascotId, color: string | null, outfit: string | null): string =>
  `${mascot}|${(color ?? DEFAULT_BOT_AVATAR_COLOR).toLowerCase()}|${wornBotOutfit(outfit) ?? ''}`

/** A bot's look as drawn: the mascot shown (a stand-in for an unknown id), its color, its outfit. Null for no mascot. */
function drawnLookKey(bot: BotLook): string | null {
  const mascot = avatarMascotId(bot.avatar)
  return mascot && lookKey(mascot, bot.avatarColor ?? null, bot.avatarOutfit ?? null)
}

/** Whether any of the bots is drawn as this mascot, whatever its color and outfit. */
export function isMascotDrawn(bots: readonly BotLook[], mascot: BotMascotId): boolean {
  return bots.some((bot) => avatarMascotId(bot.avatar) === mascot)
}

/**
 * A new bot's look when its owner chose no picture: a mascot none of `taken` is drawn as. Once every mascot
 * is drawn, a mascot, color and outfit no bot has together, changing as little as it can; any mascot when
 * those ran out. A `chosen` color or outfit is kept, and the draw is among the looks that have it.
 */
export function defaultBotLook(
  taken: readonly BotLook[] = [],
  random = Math.random,
  chosen: ChosenBotLook = {}
): DefaultBotLook {
  const pick = <T>(pool: readonly T[]): T =>
    pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]
  const looks = new Set(taken.flatMap((bot) => drawnLookKey(bot) ?? []))
  const colors: readonly (string | null)[] =
    chosen.color === undefined ? [null, ...BOT_AVATAR_COLORS.slice(1)] : [chosen.color]
  const outfits: readonly (BotAvatarOutfit | null)[] =
    chosen.outfit === undefined ? [null, ...BOT_AVATAR_OUTFITS] : [wornBotOutfit(chosen.outfit)]
  const plain = (mascot: BotMascotId): DefaultBotLook => ({
    mascot,
    color: colors[0],
    outfit: outfits[0]
  })
  const undrawn = PICKABLE_BOT_MASCOT_IDS.filter((id) => !isMascotDrawn(taken, id))
  if (undrawn.length > 0) {
    return plain(pick(undrawn))
  }
  // Each round changes more of the look than the one before.
  const rounds = [
    { colors: colors.slice(0, 1), outfits: outfits.slice(0, 1) },
    { colors, outfits: outfits.slice(0, 1) },
    { colors, outfits }
  ]
  for (const round of rounds) {
    const free = PICKABLE_BOT_MASCOT_IDS.flatMap((mascot) =>
      round.colors.flatMap((color) =>
        round.outfits.flatMap((outfit) =>
          looks.has(lookKey(mascot, color, outfit)) ? [] : [{ mascot, color, outfit }]
        )
      )
    )
    if (free.length > 0) {
      return pick(free)
    }
  }
  return plain(pick(PICKABLE_BOT_MASCOT_IDS))
}
