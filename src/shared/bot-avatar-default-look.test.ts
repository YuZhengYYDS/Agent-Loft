import { describe, expect, it } from 'vitest'
import {
  PICKABLE_BOT_MASCOT_IDS,
  defaultBotLook,
  mascotAvatar,
  type BotLook,
  type DefaultBotLook
} from './bot-avatar'
import { BOT_AVATAR_COLORS } from './bots/bot-avatar-color'
import { BOT_AVATAR_OUTFITS } from './bots/bot-avatar-outfit'

// Deterministic, so a failure repeats.
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

const stored = (look: DefaultBotLook): BotLook => ({
  avatar: mascotAvatar(look.mascot),
  avatarColor: look.color,
  avatarOutfit: look.outfit
})
const same = (a: BotLook, b: BotLook): boolean =>
  a.avatar === b.avatar &&
  (a.avatarColor ?? null) === (b.avatarColor ?? null) &&
  (a.avatarOutfit ?? null) === (b.avatarOutfit ?? null)

describe('defaultBotLook', () => {
  it('never draws a mascot a bot already wears, nor the retired S2', () => {
    const taken: BotLook[] = [
      { avatar: 'mascot:R3' },
      { avatar: 'mascot:L2', avatarColor: '#f4c4cf' },
      { avatar: 'mascot:D1', avatarOutfit: 'tie' },
      { avatar: 'mascot:S2' },
      { avatar: 'upload:1' },
      { avatar: null }
    ]
    const random = seeded(1)
    const drawn = Array.from({ length: 200 }, () => defaultBotLook(taken, random))
    expect(drawn.filter((look) => ['R3', 'L2', 'D1', 'S2'].includes(look.mascot))).toEqual([])
    expect(drawn.every((look) => look.color === null && look.outfit === null)).toBe(true)
  })

  it('repeats a mascot only once all are worn, and then never a whole look', () => {
    const random = seeded(2)
    const taken: BotLook[] = []
    const combos =
      PICKABLE_BOT_MASCOT_IDS.length * BOT_AVATAR_COLORS.length * (BOT_AVATAR_OUTFITS.length + 1)
    for (let made = 0; made < combos; made += 1) {
      const look = stored(defaultBotLook(taken, random))
      expect(taken.filter((bot) => same(bot, look))).toEqual([])
      if (made < PICKABLE_BOT_MASCOT_IDS.length) {
        expect(taken.filter((bot) => bot.avatar === look.avatar)).toEqual([])
      }
      expect(look.avatar).not.toBe('mascot:S2')
      taken.push(look)
    }
    // Every look is worn: a repeat is all that is left.
    expect(defaultBotLook(taken, random).mascot).not.toBe('S2')
  })

  it('draws over every pickable mascot when no bots are given', () => {
    const last = PICKABLE_BOT_MASCOT_IDS.length - 1
    expect(defaultBotLook(undefined, () => 0)).toEqual({
      mascot: PICKABLE_BOT_MASCOT_IDS[0],
      color: null,
      outfit: null
    })
    expect(defaultBotLook([], () => 0.999999).mascot).toBe(PICKABLE_BOT_MASCOT_IDS[last])
    expect(defaultBotLook([], () => 0.5).mascot).toBe(
      PICKABLE_BOT_MASCOT_IDS[Math.floor(PICKABLE_BOT_MASCOT_IDS.length / 2)]
    )
  })
})
