// Fixture-only character styles and palettes. Production code must never import this file.
import type { BotMascotId } from '../../../../../../shared/bot-avatar'

export type CharacterStyle = {
  hair: string
  hairHi: string
  skin: string
  skinShade: string
  shirt: string
  shirtShade: string
  accent: string
  accessory: 'glasses-star' | 'headphones' | 'bun' | 'cap' | 'messy' | 'glasses' | 'none'
}

export const CHARACTER_OUTLINE = '#2A2034'

const REFERENCE_STYLES: Partial<Record<BotMascotId, CharacterStyle>> = {
  R3: {
    hair: '#20223A',
    hairHi: '#393D63',
    skin: '#F8D4B8',
    skinShade: '#E2B493',
    shirt: '#6B4BA8',
    shirtShade: '#4F3482',
    accent: '#F7C948',
    accessory: 'glasses-star'
  },
  L2: {
    hair: '#784FB8',
    hairHi: '#9C73D9',
    skin: '#F9D9C0',
    skinShade: '#E4B99B',
    shirt: '#9D82D4',
    shirtShade: '#7B60B3',
    accent: '#F4F4FA',
    accessory: 'headphones'
  },
  D1: {
    hair: '#6B4730',
    hairHi: '#8D6246',
    skin: '#F6D1B4',
    skinShade: '#DFAF8C',
    shirt: '#2E9D8C',
    shirtShade: '#1F7A6C',
    accent: '#D9F2EC',
    accessory: 'messy'
  },
  N1: {
    hair: '#874031',
    hairHi: '#AC5947',
    skin: '#FAD9C2',
    skinShade: '#E4B79B',
    shirt: '#EA818A',
    shirtShade: '#C9626C',
    accent: '#FCE4E6',
    accessory: 'bun'
  },
  E1: {
    hair: '#3A2A24',
    hairHi: '#594239',
    skin: '#F5CEAF',
    skinShade: '#DDA984',
    shirt: '#EBB63B',
    shirtShade: '#C69222',
    accent: '#2E8F5B',
    accessory: 'cap'
  }
}

const FALLBACK_HAIR = ['#35283C', '#6B442A', '#2B3A55', '#8A4E32', '#4D3B6B', '#2F4D3F']
const FALLBACK_SHIRT = ['#5C7EC7', '#C96B84', '#4B9B7E', '#D18B47', '#7A67B8', '#528A9E']
const FALLBACK_ACCESSORY: readonly CharacterStyle['accessory'][] = [
  'none',
  'glasses',
  'messy',
  'bun',
  'headphones',
  'cap'
]

function hashMascot(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h
}

export function characterStyleFor(id: BotMascotId): CharacterStyle {
  const known = REFERENCE_STYLES[id]
  if (known) {
    return known
  }
  const h = hashMascot(id)
  return {
    hair: FALLBACK_HAIR[h % FALLBACK_HAIR.length],
    hairHi: '#78728C',
    skin: '#F6D2B5',
    skinShade: '#DFB18F',
    shirt: FALLBACK_SHIRT[(h >>> 4) % FALLBACK_SHIRT.length],
    shirtShade: '#3E3A54',
    accent: '#F4F4FA',
    accessory: FALLBACK_ACCESSORY[(h >>> 8) % FALLBACK_ACCESSORY.length]
  }
}

export type RoomPalette = {
  woodDark: string
  woodMid: string
  woodLight: string
  wall: string
  wallShade: string
  floorBase: string
  floorPlank: string
  sunBeam: string
  skyTop: string
  skyBot: string
  cityFar: string
  cityNear: string
  sofa: string
  sofaShade: string
  desk: string
  deskTop: string
  screen: string
  leaf: string
  leafDark: string
  outline: string
}

export const LIGHT_ROOM_PALETTE: RoomPalette = {
  woodDark: '#6A442A',
  woodMid: '#9E6A43',
  woodLight: '#C58E5E',
  wall: '#F6E8D1',
  wallShade: '#E8D2B2',
  floorBase: '#E5BC85',
  floorPlank: '#D2A168',
  sunBeam: 'rgba(255, 245, 212, 0.34)',
  skyTop: '#6DB6EC',
  skyBot: '#BFE4FA',
  cityFar: '#94BEE0',
  cityNear: '#6F9DC5',
  sofa: '#4B8E89',
  sofaShade: '#356C68',
  desk: '#B77D4B',
  deskTop: '#D69E68',
  screen: '#344459',
  leaf: '#4E9A48',
  leafDark: '#357332',
  outline: '#3E2723'
}

export const DARK_ROOM_PALETTE: RoomPalette = {
  woodDark: '#36231C',
  woodMid: '#583A2B',
  woodLight: '#76513C',
  wall: '#2C283A',
  wallShade: '#231F2E',
  floorBase: '#4B3A32',
  floorPlank: '#3C2D27',
  sunBeam: 'rgba(130, 150, 210, 0.12)',
  skyTop: '#1A2444',
  skyBot: '#2D3C63',
  cityFar: '#394B72',
  cityNear: '#273554',
  sofa: '#2F6161',
  sofaShade: '#214747',
  desk: '#694730',
  deskTop: '#845B3E',
  screen: '#233245',
  leaf: '#387542',
  leafDark: '#26542E',
  outline: '#16111D'
}
