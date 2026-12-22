import { useEffect, useRef } from 'react'
import type { BotMascotId } from '../../../../shared/bot-avatar'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { pixelPeople } from './pixel-people'
import type { PixelBubble, PixelPortraitKind, PixelPose, PixelView } from './pixel-people-contract'

const HERO_CHARACTERS: readonly { id: BotMascotId; name: string; role: string; bg: string }[] = [
  { id: 'R3', name: 'Fable 5.2 (R3)', role: 'Commander', bg: '#DCD2F5' },
  { id: 'L2', name: 'Helium (L2)', role: 'Pixel Art', bg: '#E6DCF8' },
  { id: 'D1', name: 'Opus5.5 (D1)', role: 'Data', bg: '#D4ECE8' },
  { id: 'N1', name: 'neon4 (N1)', role: 'UI Shell', bg: '#F8DDD8' },
  { id: 'E1', name: 'astra6.3 (E1)', role: 'QA', bg: '#F8EAC8' }
]

const POSES: readonly PixelPose[] = ['idle', 'typing', 'raise-hand']
const BUBBLES: readonly PixelBubble[] = [
  'question',
  'alert',
  'check',
  'hourglass',
  'thought',
  'stop',
  'sleep',
  'letter',
  'file'
]

function PortraitCanvas({
  id,
  kind,
  scale,
  bg
}: {
  id: BotMascotId
  kind: PixelPortraitKind
  scale: number
  bg: string
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const size = pixelPeople.portraitSize(kind)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) {
      return
    }
    canvas.width = size * scale
    canvas.height = size * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    pixelPeople.drawPortrait(ctx, { mascotId: id, outfit: null }, kind, 0, 0, scale)
  }, [id, kind, scale, size])

  return (
    <canvas
      ref={ref}
      style={{
        width: size * scale,
        height: size * scale,
        imageRendering: 'pixelated',
        backgroundColor: bg,
        borderRadius: 6
      }}
    />
  )
}

function SeatedCanvas({
  id,
  pose,
  view,
  scale
}: {
  id: BotMascotId
  pose: PixelPose
  view: PixelView
  scale: number
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const dims = pixelPeople.seatedSize(view)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) {
      return
    }
    canvas.width = dims.width * scale
    canvas.height = dims.height * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    pixelPeople.drawSeated(ctx, { mascotId: id, outfit: null }, pose, 0, view, 0, 0, scale)
  }, [dims.height, dims.width, id, pose, scale, view])

  return (
    <canvas
      ref={ref}
      className="rounded border border-border/60 bg-muted/60 dark:bg-secondary"
      style={{
        width: dims.width * scale,
        height: dims.height * scale,
        imageRendering: 'pixelated'
      }}
    />
  )
}

function BubbleCanvas({
  bubble,
  scale
}: {
  bubble: PixelBubble
  scale: number
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const size = pixelPeople.bubbleSize

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) {
      return
    }
    canvas.width = size * scale
    canvas.height = size * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    pixelPeople.drawBubble(ctx, bubble, 0, 0, 0, scale)
  }, [bubble, scale, size])

  return (
    <canvas
      ref={ref}
      style={{ width: size * scale, height: size * scale, imageRendering: 'pixelated' }}
    />
  )
}

function PeopleSheet(): React.JSX.Element {
  return (
    <div className="space-y-2.5 bg-background p-4 text-foreground">
      <div className="flex items-baseline justify-between border-b border-border pb-1.5">
        <div className="text-sm font-semibold">
          Living Pixel Tower — Hero Characters (M1, {pixelPeople.artVersion})
        </div>
        <div className="font-mono text-2xs text-muted-foreground">
          icon 16px · portrait 32px · bust 48px · seated 28×40 / front 32×40
        </div>
      </div>

      <div className="space-y-2">
        {HERO_CHARACTERS.map((hero) => (
          <div
            key={hero.id}
            className="flex flex-wrap items-end gap-4 rounded-lg border border-border bg-card px-3 py-2"
          >
            <div className="w-32 shrink-0 self-center">
              <div className="text-xs font-semibold">{hero.name}</div>
              <div className="text-2xs text-muted-foreground">{hero.role}</div>
            </div>

            <div className="flex flex-col items-center gap-0.5">
              <PortraitCanvas id={hero.id} kind="icon" scale={3} bg={hero.bg} />
              <span className="font-mono text-3xs text-muted-foreground">icon 3x</span>
            </div>

            <div className="flex flex-col items-center gap-0.5">
              <PortraitCanvas id={hero.id} kind="portrait" scale={3} bg={hero.bg} />
              <span className="font-mono text-3xs text-muted-foreground">portrait 3x</span>
            </div>

            <div className="flex flex-col items-center gap-0.5">
              <PortraitCanvas id={hero.id} kind="bust" scale={2} bg={hero.bg} />
              <span className="font-mono text-3xs text-muted-foreground">bust 2x</span>
            </div>

            {POSES.map((pose) => (
              <div key={pose} className="flex flex-col items-center gap-0.5">
                <SeatedCanvas id={hero.id} pose={pose} view="right" scale={2} />
                <span className="font-mono text-3xs text-muted-foreground">{pose} (R)</span>
              </div>
            ))}

            <div className="flex flex-col items-center gap-0.5">
              <SeatedCanvas id={hero.id} pose="typing" view="left" scale={2} />
              <span className="font-mono text-3xs text-muted-foreground">typing (L)</span>
            </div>

            <div className="flex flex-col items-center gap-0.5">
              <SeatedCanvas id={hero.id} pose="typing" view="front" scale={2} />
              <span className="font-mono text-3xs text-muted-foreground">front</span>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-5 rounded-lg border border-border bg-card px-3 py-2">
        <div className="text-xs font-semibold">Status Bubbles (16×16 @ 3x)</div>
        {BUBBLES.map((b) => (
          <div key={b} className="flex flex-col items-center gap-0.5">
            <BubbleCanvas bubble={b} scale={3} />
            <span className="font-mono text-3xs text-muted-foreground">{b}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export const heroSheet = defineFixture({
  width: 980,
  render: () => <PeopleSheet />
})
