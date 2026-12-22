import { cn } from '@/lib/class-names'
import type { Bot } from '../../../../shared/bot-types'
import { useBotAvatarLook } from './bot-avatar-image'
import type { BotOnHost } from '@/lib/bot-hosts'
import { botFallback } from '../../../../shared/bots/bot-avatar-fallback'
import type { BotMascotId } from '../../../../shared/bot-avatar'
import { wornBotOutfit } from '../../../../shared/bots/bot-avatar-outfit'
import { avatarMascotId } from '../../../../shared/tower/tower-stand-in-mascot'
import type { BotMascotLook, BotPictureSize } from './bot-pixel-mascot'
import { BotPictureGeneratingVeil, PixelMascotTile } from './PixelMascotTile'
import { useBotPictureGenerating } from './avatar-generation-requests'

type BotAvatarBot = Pick<Bot, 'id' | 'name' | 'avatar' | 'avatarColor' | 'avatarOutfit'> & BotOnHost

function BotMascotAvatar({
  bot,
  id,
  size,
  className,
  style
}: {
  bot: BotAvatarBot
  id: BotMascotId
  size?: BotPictureSize
  className?: string
  style?: React.CSSProperties
}): React.JSX.Element {
  return (
    <PixelMascotTile
      id={id}
      color={bot.avatarColor}
      outfit={wornBotOutfit(bot.avatarOutfit)}
      size={size}
      generating={useBotPictureGenerating(bot)}
      className={cn('size-6 rounded-md', className)}
      style={style}
    />
  )
}

function BotCustomAvatar({
  bot,
  className,
  style
}: {
  bot: BotAvatarBot
  className?: string
  style?: React.CSSProperties
}): React.JSX.Element {
  const look = useBotAvatarLook(bot)
  return (
    <BotAvatarTile
      src={look.src}
      fallback={botFallback(bot)}
      className={className}
      style={style}
      generating={useBotPictureGenerating(bot)}
    />
  )
}

/** The bot's picture, else its emoji, else its initial; veiled with a spinner while a new one is being
 *  made for it, from a picker open or closed. */
export function BotAvatar({
  bot,
  size,
  className,
  style
}: {
  bot: BotAvatarBot
  /** 'large' for a picture over about 48 px: the size a mascot is drawn at before its tile is measured. */
  size?: BotPictureSize
  className?: string
  style?: React.CSSProperties
}): React.JSX.Element {
  const mascot = avatarMascotId(bot.avatar)
  if (mascot) {
    return <BotMascotAvatar bot={bot} id={mascot} size={size} className={className} style={style} />
  }
  return <BotCustomAvatar bot={bot} className={className} style={style} />
}

/** A bot on another computer, by the avatar its mail carried: its mascot or emoji, else its initial
 *  (an upload stays on that computer). */
export function CarriedBotAvatar({
  name,
  avatar,
  className
}: {
  name: string
  avatar: string | null
  className?: string
}): React.JSX.Element {
  const mascot = avatarMascotId(avatar)
  if (mascot) {
    return (
      <PixelMascotTile id={mascot} color={null} className={cn('size-6 rounded-md', className)} />
    )
  }
  return <BotAvatarTile src={null} fallback={botFallback({ name, avatar })} className={className} />
}

/** The tile itself, for a picture not yet saved to a bot (the New bot dialog); a `mascot` draws its pixel character in place of `src`. */
export function BotAvatarTile({
  src,
  fallback,
  mascot,
  className,
  style,
  generating = false
}: {
  src: string | null
  fallback: React.ReactNode
  mascot?: BotMascotLook | null
  className?: string
  style?: React.CSSProperties
  /** A new picture is being made: a light veil with a spinner, the current face still showing. */
  generating?: boolean
}): React.JSX.Element {
  if (mascot) {
    return (
      <PixelMascotTile
        {...mascot}
        style={style}
        generating={generating}
        className={cn('size-6 rounded-md', className)}
      />
    )
  }
  return (
    <span
      aria-hidden
      style={style}
      className={cn(
        'relative flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted text-xs font-semibold text-foreground',
        src && 'border-0 bg-transparent',
        className
      )}
    >
      {src ? (
        <img
          src={src}
          alt=""
          decoding="async"
          draggable={false}
          className="size-full object-cover"
        />
      ) : (
        fallback
      )}
      {generating ? <BotPictureGeneratingVeil /> : null}
    </span>
  )
}
