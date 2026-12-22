// A new bot's picture before it exists: a random mascot, or an upload saved once the bot is made.
// New bot and Import from another app share it.
import { useState } from 'react'
import { toast } from 'sonner'
import { useTranslate } from '@/i18n/use-translate'
import { uploadBotAvatar, useHostBots } from '@/lib/bot-catalog'
import { useBotHostHas } from '@/lib/bot-host-status'
import {
  BOTS_AVATAR_COLOR_RUNTIME_CAPABILITY,
  BOTS_AVATAR_OUTFIT_RUNTIME_CAPABILITY
} from '../../../../shared/bot-runtime-capabilities'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { PICKABLE_BOT_MASCOT_IDS, isBotMascotId, mascotAvatar } from '../../../../shared/bot-avatar'
import {
  defaultBotLook,
  isMascotDrawn,
  type BotLook
} from '../../../../shared/bots/bot-default-look'
import type { Bot } from '../../../../shared/bot-types'
import { botErrorMessage } from './bot-presentation'
import type { BotMascotLook } from './bot-pixel-mascot'
import { wornBotOutfit, type BotAvatarOutfit } from '../../../../shared/bots/bot-avatar-outfit'
import {
  generatedPictureDescription,
  keepSavedPictureDescription
} from './generated-avatar-descriptions'
import { pictureMascotIndex, type BotPictureCustom, type BotPictureValue } from './BotPicturePicker'
import { noteBotPictureChoice } from './bot-picture-ops'
import { newAvatarDraftKey } from './use-avatar-generation'
import type { GenerateFaceDraft } from './AvatarGenerateFace'

type OpeningLook = { value: BotPictureValue; color: string | null; outfit: string | null }

// Opens on the bot's own mascot, or a suggested one no bot of the host wears, else on a look none has, so no bot is created without a picture.
function openingLook(
  taken: readonly BotLook[],
  chosen: string | undefined,
  initialUpload: string | undefined,
  look: { color?: string; outfit?: string } | undefined,
  suggested: string | undefined
): OpeningLook {
  const shared = { color: look?.color ?? null, outfit: look?.outfit ?? null }
  if (initialUpload) {
    return { value: { kind: 'custom' }, ...shared }
  }
  const free =
    suggested && isBotMascotId(suggested) && !isMascotDrawn(taken, suggested)
      ? suggested
      : undefined
  const opensOn = chosen ?? free
  const index = opensOn && isBotMascotId(opensOn) ? PICKABLE_BOT_MASCOT_IDS.indexOf(opensOn) : -1
  if (index !== -1) {
    return { value: { kind: 'mascot', index }, ...shared }
  }
  const drawn = defaultBotLook(taken)
  return {
    value: { kind: 'mascot', index: PICKABLE_BOT_MASCOT_IDS.indexOf(drawn.mascot) },
    color: look?.color ?? drawn.color,
    outfit: look?.outfit ?? drawn.outfit
  }
}

/** An uploaded picture, placed just after the mascot it was chosen from. */
type NewBotUpload = { png: string; after: number }

export type NewBotPicture = {
  /** For BotPicturePicker. */
  value: BotPictureValue
  custom: BotPictureCustom | null
  descriptionDraft: GenerateFaceDraft
  onChange: (value: BotPictureValue) => void
  onUpload: (png: string, after: number) => void
  /** A picture taken by paste, drop or upload: it replaces the custom one in place, or lands beside the
   *  mascot shown. */
  placeUpload: (png: string) => void
  /** The mascot's tile color; null is its own sky blue. */
  color: string | null
  /** Absent when the host can't store a color. */
  onColorChange?: (color: string | null) => void
  /** What the mascot wears; null is nothing. */
  outfit: BotAvatarOutfit | null
  /** Absent when the host can't store an outfit. */
  onOutfitChange?: (outfit: BotAvatarOutfit | null) => void
  /** The upload shown, as an image URL; null when a mascot is. */
  src: string | null
  /** The built-in character shown, drawn as pixels; null when an upload is. */
  mascot: BotMascotLook | null
  /** createBot's `avatar`: the mascot shown, or the one before an upload, which the bot keeps if the upload is refused. */
  avatar: string
  /** createBot's `avatarColor`: set only when a mascot is shown on another color. */
  avatarColor: string | undefined
  /** createBot's `avatarOutfit`: set only when a mascot is shown wearing one, or a shared one this version
   *  doesn't draw, which the bot keeps for a newer Agent Loft. */
  avatarOutfit: string | undefined
  /** The upload shown, as base64 PNG; null when a mascot is. */
  shownUpload: string | null
  /** Whether the owner changed anything — a pick, upload, color, outfit or typed description — so
   *  leaving must confirm the discard. */
  dirty: boolean
  /** Saves an upload to the bot just made; the bot as it is afterwards. */
  saveUpload: (bot: Bot) => Promise<Bot>
  reset: () => void
  /** Names the mascot, color and outfit choices in the picture ledger, so a picture still being generated
   *  doesn't land on top of a newer one. */
  choiceKey: string
}

export type NewBotHostLooks = {
  colors: boolean
  outfits: boolean
  /** The looks of the host's bots, which the opening picture avoids; absent, none are known. */
  taken?: readonly BotLook[]
}

/** Whether the host saves a tile color and an outfit with a new bot, and the looks its bots have. */
export function useNewBotHostLooks(hostId: ExecutionHostId): NewBotHostLooks {
  return {
    colors: useBotHostHas(hostId, BOTS_AVATAR_COLOR_RUNTIME_CAPABILITY),
    outfits: useBotHostHas(hostId, BOTS_AVATAR_OUTFIT_RUNTIME_CAPABILITY),
    taken: useHostBots(hostId)
  }
}

/** `mascot` is the bot's own and always kept; `suggested` is another bot's proposal, kept only while no
 *  bot of the host wears it. `initialUpload` (base64 PNG) opens on that picture, placed first, as a shared
 *  bot's own; `look` opens the mascot on a shared bot's tile color and outfit; `host` says whether the
 *  host stores them. */
export function useNewBotPicture(
  host: NewBotHostLooks,
  mascot?: string,
  initialUpload?: string,
  look?: { color?: string; outfit?: string },
  suggested?: string
): NewBotPicture {
  const t = useTranslate()
  const [choiceKey] = useState(newAvatarDraftKey)
  const [dirty, setDirty] = useState(false)
  const [opening] = useState(() =>
    openingLook(host.taken ?? [], mascot, initialUpload, look, suggested)
  )
  const [value, setValue] = useState<BotPictureValue>(opening.value)
  const [picked, setColor] = useState<string | null>(opening.color)
  const [description, setDescription] = useState('')
  const color = host.colors ? picked : null
  const [pickedOutfit, setOutfit] = useState<string | null>(opening.outfit)
  const outfit = host.outfits ? wornBotOutfit(pickedOutfit) : null
  const [upload, setUpload] = useState<NewBotUpload | null>(() =>
    initialUpload ? { png: initialUpload, after: -1 } : null
  )
  const custom = upload && {
    src: `data:image/png;base64,${upload.png}`,
    fallback: '',
    after: upload.after,
    description:
      generatedPictureDescription(upload.png) ?? t('bots.new.pictureUpload', 'Your image')
  }
  const showingUpload = value.kind === 'custom' && upload !== null
  const mascotId =
    PICKABLE_BOT_MASCOT_IDS[pictureMascotIndex(value, custom)] ?? PICKABLE_BOT_MASCOT_IDS[0]
  return {
    value,
    custom,
    descriptionDraft: {
      value: description,
      onChange: (next) => {
        setDirty(true)
        setDescription(next)
      }
    },
    onChange: (next) => {
      noteBotPictureChoice(choiceKey)
      setDirty(true)
      setValue(next)
    },
    onUpload: (png, after) => {
      setDirty(true)
      setUpload({ png, after })
      setValue({ kind: 'custom' })
    },
    placeUpload: (png) => {
      setDirty(true)
      setUpload({
        png,
        after: showingUpload && upload ? upload.after : pictureMascotIndex(value, custom)
      })
      setValue({ kind: 'custom' })
    },
    color,
    onColorChange: host.colors
      ? (next) => {
          noteBotPictureChoice(choiceKey)
          setDirty(true)
          setColor(next)
        }
      : undefined,
    outfit,
    onOutfitChange: host.outfits
      ? (next) => {
          noteBotPictureChoice(choiceKey)
          setDirty(true)
          setOutfit(next)
        }
      : undefined,
    src: showingUpload && custom ? custom.src : null,
    mascot: showingUpload && custom ? null : { id: mascotId, color, outfit },
    avatar: mascotAvatar(mascotId),
    avatarColor: showingUpload || !color ? undefined : color,
    avatarOutfit: showingUpload || !host.outfits || !pickedOutfit ? undefined : pickedOutfit,
    shownUpload: showingUpload ? upload.png : null,
    dirty,
    saveUpload: async (bot) =>
      showingUpload
        ? // Settings can try again if the upload is refused.
          uploadBotAvatar(bot, upload.png).then(
            (saved) => {
              keepSavedPictureDescription(saved, upload.png)
              return saved
            },
            (error: unknown) => {
              toast.error(botErrorMessage(error))
              return bot
            }
          )
        : bot,
    reset: () => {
      setDirty(false)
      setDescription('')
      const next = openingLook(host.taken ?? [], mascot, initialUpload, look, suggested)
      setColor(next.color)
      setOutfit(next.outfit)
      setValue(next.value)
      setUpload(initialUpload ? { png: initialUpload, after: -1 } : null)
    },
    choiceKey
  }
}
