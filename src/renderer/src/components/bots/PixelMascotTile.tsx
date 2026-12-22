// A built-in bot picture: its pixel character on the bot's tile color, drawn at a whole number of device pixels
// per art pixel so no column is ever uneven.
import { useLayoutEffect, useState } from 'react'
import type React from 'react'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { cn } from '@/lib/class-names'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../shared/bots/bot-avatar-color'
import { pixelMascotDraw, type BotMascotLook, type BotPictureSize } from './bot-pixel-mascot'

// Before a tile is measured it is taken to be as big as its size prop usually means (a 24 px list tile, a 128 px preview).
const UNMEASURED_CSS_SIDE: Record<BotPictureSize, number> = { small: 24, large: 128 }

const watched = new Map<Element, () => void>()
let sharedObserver: ResizeObserver | null = null

function watchTile(node: HTMLElement, onChange: () => void): () => void {
  if (typeof ResizeObserver === 'undefined') {
    return () => {}
  }
  sharedObserver ??= new ResizeObserver((entries) => {
    for (const entry of entries) {
      watched.get(entry.target)?.()
    }
  })
  watched.set(node, onChange)
  sharedObserver.observe(node)
  return () => {
    watched.delete(node)
    sharedObserver?.unobserve(node)
  }
}

function deviceRatio(): number {
  return typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
}

type Measure = { cssSide: number; ratio: number }

/** Over a picture being replaced by one still being made. */
export function BotPictureGeneratingVeil(): React.JSX.Element {
  return (
    <span className="absolute inset-0 flex items-center justify-center rounded-[inherit] bg-black/40 text-white">
      <LoadingSpinner className="size-1/2 max-h-4 max-w-4" />
    </span>
  )
}

export function PixelMascotTile({
  id,
  color,
  outfit = null,
  size = 'small',
  className,
  style,
  generating = false
}: Omit<BotMascotLook, 'outfit'> & {
  outfit?: BotMascotLook['outfit']
  size?: BotPictureSize
  className?: string
  style?: React.CSSProperties
  /** A new picture is being made: a light veil with a spinner, the current face still showing. */
  generating?: boolean
}): React.JSX.Element {
  const [node, setNode] = useState<HTMLSpanElement | null>(null)
  const [measure, setMeasure] = useState<Measure>(() => ({
    cssSide: UNMEASURED_CSS_SIDE[size],
    ratio: deviceRatio()
  }))

  useLayoutEffect(() => {
    if (!node) {
      return
    }
    const read = (): void => {
      const cssSide = Math.min(node.clientWidth, node.clientHeight)
      if (cssSide <= 0) {
        return
      }
      const ratio = deviceRatio()
      setMeasure((last) =>
        last.cssSide === cssSide && last.ratio === ratio ? last : { cssSide, ratio }
      )
    }
    read()
    window.addEventListener('resize', read)
    const stop = watchTile(node, read)
    return () => {
      window.removeEventListener('resize', read)
      stop()
    }
  }, [node])

  const deviceSide = Math.round(measure.cssSide * measure.ratio)
  const draw = pixelMascotDraw(deviceSide)
  const imageDevice = draw.artSide * draw.scale
  const inset = `${Math.floor((deviceSide - imageDevice) / 2) / measure.ratio}px`
  const imageCss = `${imageDevice / measure.ratio}px`

  return (
    <span
      ref={setNode}
      aria-hidden
      // The tile color is part of the picture, so forced-colors mode leaves it be; controls sit outside.
      style={{
        ...style,
        backgroundColor: color ?? DEFAULT_BOT_AVATAR_COLOR,
        forcedColorAdjust: 'none'
      }}
      className={cn('relative block shrink-0 overflow-hidden', className)}
    >
      <img
        src={pixelPeople.portraitUrl({ mascotId: id, outfit }, draw.sprite, draw.scale)}
        alt=""
        draggable={false}
        style={{
          left: inset,
          top: inset,
          width: imageCss,
          height: imageCss,
          imageRendering: 'pixelated'
        }}
        className="pointer-events-none absolute max-w-none"
      />
      {generating ? <BotPictureGeneratingVeil /> : null}
    </span>
  )
}
