import { describe, expect, it } from 'vitest'
import { PICKABLE_BOT_MASCOT_IDS, mascotAvatar } from '../bot-avatar'
import { standInMascotId } from '../tower/tower-stand-in-mascot'
import { BOT_AVATAR_COLORS, DEFAULT_BOT_AVATAR_COLOR } from './bot-avatar-color'
import { BOT_AVATAR_OUTFITS } from './bot-avatar-outfit'
import { defaultBotLook, type BotLook, type DefaultBotLook } from './bot-default-look'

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

  it('draws an unknown id as its stand-in, and compares colors as drawn', () => {
    const standIn = standInMascotId('Z9')
    const taken: BotLook[] = [
      ...PICKABLE_BOT_MASCOT_IDS.filter((id) => id !== standIn).map((id) => ({
        avatar: mascotAvatar(id),
        avatarColor: DEFAULT_BOT_AVATAR_COLOR.toUpperCase()
      })),
      { avatar: 'mascot:Z9', avatarOutfit: 'not-drawn-yet' }
    ]
    const random = seeded(3)
    for (let draw = 0; draw < 200; draw += 1) {
      const look = defaultBotLook(taken, random)
      expect(look.color === null && look.outfit === null).toBe(false)
    }
  })

  it('keeps a chosen color or outfit and changes only what is left', () => {
    const random = seeded(4)
    const worn: BotLook[] = PICKABLE_BOT_MASCOT_IDS.map((id) => ({ avatar: mascotAvatar(id) }))
    for (let draw = 0; draw < 200; draw += 1) {
      const sky = defaultBotLook(worn, random, { color: DEFAULT_BOT_AVATAR_COLOR })
      expect(sky.color).toBe(DEFAULT_BOT_AVATAR_COLOR)
      expect(sky.outfit).not.toBeNull()
      expect(defaultBotLook(worn, random, { outfit: 'tie' })).toMatchObject({
        color: null,
        outfit: 'tie'
      })
      expect(defaultBotLook(worn, random, { color: '#ffffff', outfit: 'tie' })).toMatchObject({
        color: '#ffffff',
        outfit: 'tie'
      })
    }
    const free = defaultBotLook(worn.slice(1), random, { color: '#ffffff', outfit: 'tie' })
    expect(free).toEqual({ mascot: PICKABLE_BOT_MASCOT_IDS[0], color: '#ffffff', outfit: 'tie' })
  })
})
