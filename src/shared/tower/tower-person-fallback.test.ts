import { describe, expect, it } from 'vitest'
import { BOT_MASCOT_IDS } from '../bot-avatar'
import { towerPersonMascotId } from './tower-person-fallback'

describe('towerPersonMascotId', () => {
  it('hashes the member id into the frozen stand-in pool', () => {
    const cases: [string, string][] = [
      ['sample-r01', 'H1'],
      ['member-1', 'K2'],
      ['héllo', 'P3'],
      ['a', 'R3']
    ]
    for (const [memberId, expected] of cases) {
      expect(towerPersonMascotId({ avatar: null, memberId })).toBe(expected)
    }
  })

  it('prefers a known mascot avatar, then a known generated-over mascot', () => {
    expect(
      towerPersonMascotId({ avatar: 'mascot:D1', generatedOverMascot: 'E1', memberId: 'a' })
    ).toBe('D1')
    expect(towerPersonMascotId({ avatar: 'mascot:S2', memberId: 'a' })).toBe('S2')
    expect(towerPersonMascotId({ avatar: '🦊', generatedOverMascot: 'E1', memberId: 'a' })).toBe(
      'E1'
    )
    expect(
      towerPersonMascotId({ avatar: 'mascot:ZZ', generatedOverMascot: 'nope', memberId: 'a' })
    ).toBe('R3')
  })

  it('returns the same face when fed its own output', () => {
    const avatars: (string | null)[] = [
      ...BOT_MASCOT_IDS.map((id) => `mascot:${id}`),
      null,
      '🦊',
      'upload:3',
      'mascot:U9'
    ]
    for (const avatar of avatars) {
      const first = towerPersonMascotId({ avatar, memberId: 'member-1' })
      expect(towerPersonMascotId({ avatar: `mascot:${first}`, memberId: 'other' })).toBe(first)
    }
  })

  it('never lets the hash stand-in pick the retired S2', () => {
    for (let i = 0; i < 200; i++) {
      expect(towerPersonMascotId({ avatar: null, memberId: `m-${i}` })).not.toBe('S2')
    }
  })
})
