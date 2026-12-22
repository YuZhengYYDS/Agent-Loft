// What a pixel mascot tile needs to draw one character, and how big to draw it on a screen of whole device pixels.
import type { BotMascotId } from '../../../../shared/bot-avatar'
import type { BotAvatarOutfit } from '../../../../shared/bots/bot-avatar-outfit'

/** 'large' for a picture over about 48 px: it only sets the size drawn before the tile is measured. */
export type BotPictureSize = 'small' | 'large'

/** One built-in character as a bot shows it: on its tile color, wearing its outfit. */
export type BotMascotLook = {
  id: BotMascotId
  color: string | null | undefined
  outfit: BotAvatarOutfit | null
}

const ICON_ART_SIDE = 16
const PORTRAIT_ART_SIDE = 32

export type PixelMascotDraw = { sprite: 'icon' | 'portrait'; artSide: number; scale: number }

/** The sprite and whole-number scale that fit a tile `deviceSide` device pixels wide; never stretched. */
export function pixelMascotDraw(deviceSide: number): PixelMascotDraw {
  const side = Number.isFinite(deviceSide) ? Math.max(0, Math.floor(deviceSide)) : 0
  if (side < PORTRAIT_ART_SIDE) {
    return {
      sprite: 'icon',
      artSide: ICON_ART_SIDE,
      scale: Math.max(1, Math.floor(side / ICON_ART_SIDE))
    }
  }
  return {
    sprite: 'portrait',
    artSide: PORTRAIT_ART_SIDE,
    scale: Math.max(1, Math.floor(side / PORTRAIT_ART_SIDE))
  }
}
