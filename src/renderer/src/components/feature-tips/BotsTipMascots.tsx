import { useEffect, useState, type JSX } from 'react'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import type { BotMascotId } from '../../../../shared/bot-avatar'
import { on } from './bots-tip-pieces'

// Why: they rise once the dialog has settled from its 200 ms open.
const RISE_AFTER_MS = 260

const BUST_ART_SIDE = 48
const BUST_CSS_SIDE = 144

/** A pixel character from the chest up, at a whole number of device pixels per art pixel. */
function Bust({ id }: { id: BotMascotId }): JSX.Element {
  const ratio = window.devicePixelRatio || 1
  const scale = Math.max(1, Math.round((BUST_CSS_SIDE * ratio) / BUST_ART_SIDE))
  const side = `${(BUST_ART_SIDE * scale) / ratio}px`
  return (
    <img
      src={pixelPeople.portraitUrl({ mascotId: id, outfit: null }, 'bust', scale)}
      alt=""
      draggable={false}
      style={{ width: side, height: side, imageRendering: 'pixelated' }}
    />
  )
}

/**
 * Two of the bots peeking over the dialog's top edge, their bodies behind it. Still under reduced motion.
 */
export function BotsTipMascots({
  open,
  reducedMotion
}: {
  open: boolean
  reducedMotion: boolean
}): JSX.Element {
  const [risen, setRisen] = useState(false)
  useEffect(() => {
    if (!open) {
      setRisen(false)
      return
    }
    if (reducedMotion) {
      setRisen(true)
      return
    }
    const id = window.setTimeout(() => setRisen(true), RISE_AFTER_MS)
    return () => window.clearTimeout(id)
  }, [open, reducedMotion])
  return (
    <div aria-hidden>
      <div className="bt-mascot-bodies" data-mascots {...on(risen)}>
        <span className="bt-mk bt-mk-monkey">
          <Bust id="E1" />
        </span>
        <span className="bt-mk bt-mk-penguin">
          <Bust id="A1" />
        </span>
      </div>
    </div>
  )
}
