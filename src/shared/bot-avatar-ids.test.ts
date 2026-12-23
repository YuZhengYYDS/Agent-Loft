import { describe, expect, it } from 'vitest'
import {
  BOT_MASCOT_IDS,
  PICKABLE_BOT_MASCOT_IDS,
  parseBotAvatar,
  type BotMascotId
} from './bot-avatar'
import { avatarMascotId } from './tower/tower-stand-in-mascot'

const NEW_IDS = ['U1', 'V1', 'W1', 'X1', 'Y1', 'Z1', 'A2', 'B2', 'C2', 'D2', 'E2', 'F2']

describe('mascot ids', () => {
  it('lists the twenty old ids and then the twelve new ones in order', () => {
    expect(BOT_MASCOT_IDS).toHaveLength(32)
    expect(BOT_MASCOT_IDS.slice(0, 3)).toEqual(['A1', 'B1', 'D1'])
    expect(BOT_MASCOT_IDS.slice(20)).toEqual(NEW_IDS)
  })

  it('parses every id as a mascot avatar', () => {
    for (const id of BOT_MASCOT_IDS) {
      expect(parseBotAvatar(`mascot:${id}`)).toMatchObject({ kind: 'mascot', id })
    }
  })

  it('offers 31 faces and never the retired S2', () => {
    const pickable: readonly BotMascotId[] = PICKABLE_BOT_MASCOT_IDS
    expect(pickable).toHaveLength(31)
    expect(pickable).not.toContain('S2')
    expect(pickable).toContain('F2')
  })

  it('still maps an unknown id to the frozen stand-in', () => {
    expect(parseBotAvatar('mascot:Z9')).toBeNull()
    expect(avatarMascotId('mascot:Z9')).toBe('D1')
  })
})
