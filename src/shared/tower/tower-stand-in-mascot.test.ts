import { describe, expect, it } from 'vitest'
import { avatarMascotId, standInMascotId } from './tower-stand-in-mascot'

describe('standInMascotId', () => {
  it('hashes an unknown id into the frozen pool', () => {
    const cases: [string, string][] = [
      ['Z9', 'D1'],
      ['X1', 'A1'],
      ['fable', 'J1'],
      ['日本', 'L2']
    ]
    for (const [id, expected] of cases) {
      expect(standInMascotId(id)).toBe(expected)
    }
  })
})

describe('avatarMascotId', () => {
  it('keeps known ids, stands in for unknown mascot ids, and ignores other avatars', () => {
    expect(avatarMascotId('mascot:R3')).toBe('R3')
    expect(avatarMascotId('mascot:Z9')).toBe('D1')
    expect(avatarMascotId('upload:abc')).toBeNull()
    expect(avatarMascotId('🦊')).toBeNull()
    expect(avatarMascotId(null)).toBeNull()
  })
})
