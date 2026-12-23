// A mascot's look drawn once as the 512 px PNG its bot's Slack app shows: its pixel character on the tile
// color, wearing its outfit, at 16 device pixels per art pixel.
import { encodeBase64Bytes } from '@/lib/base64-bytes'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { BOT_AVATAR_SIZE, type BotMascotId } from '../../../../shared/bot-avatar'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../shared/bots/bot-avatar-color'
import type { BotAvatarOutfit } from '../../../../shared/bots/bot-avatar-outfit'

const ART_PIXEL = 16

/** Base64 PNG of the look; null when the canvas can't be drawn on. */
export async function drawBotSlackIcon(
  id: BotMascotId,
  color: string | null,
  outfit: BotAvatarOutfit | null
): Promise<string | null> {
  const canvas = document.createElement('canvas')
  canvas.width = BOT_AVATAR_SIZE
  canvas.height = BOT_AVATAR_SIZE
  try {
    const context = canvas.getContext('2d')
    if (!context) {
      return null
    }
    context.fillStyle = color ?? DEFAULT_BOT_AVATAR_COLOR
    context.fillRect(0, 0, BOT_AVATAR_SIZE, BOT_AVATAR_SIZE)
    pixelPeople.drawPortrait(context, { mascotId: id, outfit }, 'portrait', 0, 0, ART_PIXEL)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) {
      return null
    }
    return encodeBase64Bytes(new Uint8Array(await blob.arrayBuffer()))
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}
