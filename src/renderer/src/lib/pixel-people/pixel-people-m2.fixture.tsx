import { useEffect, useRef } from 'react'
import type { BotMascotId } from '../../../../shared/bot-avatar'
import { BOT_AVATAR_OUTFITS, type BotAvatarOutfit } from '../../../../shared/bots/bot-avatar-outfit'
import rosterData from '../../assets/pixel-tower/people-roster.json'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { pixelPeople } from './pixel-people'
import type { PixelBubble, PixelPortraitKind, PixelPose, PixelView } from './pixel-people-contract'

const LEGACY_IDS = rosterData.legacyIds as readonly string[]
const NEW_IDS = rosterData.newIds as readonly string[]
const MATRIX_CHARS: readonly string[] = ['R3', 'L2', 'N1', 'E1']
const ALL_POSES: readonly PixelPose[] = [
  'idle',
  'typing',
  'thinking',
  'waiting',
  'raise-hand',
  'reading',
  'cheer',
  'slump',
  'stopped',
  'away'
]
const ALL_BUBBLES: readonly PixelBubble[] = [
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

function asMascot(id: string): BotMascotId {
  return id as BotMascotId
}

function PortraitTile({
  id,
  outfit = null,
  kind,
  scale
}: {
  id: string
  outfit?: BotAvatarOutfit | null
  kind: PixelPortraitKind
  scale: number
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
    pixelPeople.drawPortrait(ctx, { mascotId: asMascot(id), outfit }, kind, 0, 0, scale)
  }, [id, kind, outfit, scale, size])

  return (
    <canvas
      ref={ref}
      className="rounded border border-border/60 bg-muted/60 dark:bg-secondary"
      style={{ width: size * scale, height: size * scale, imageRendering: 'pixelated' }}
    />
  )
}

function SeatedTile({
  id,
  outfit = null,
  pose,
  frame = 0,
  view,
  scale
}: {
  id: string
  outfit?: BotAvatarOutfit | null
  pose: PixelPose
  frame?: number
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
    pixelPeople.drawSeated(ctx, { mascotId: asMascot(id), outfit }, pose, frame, view, 0, 0, scale)
  }, [dims.height, dims.width, frame, id, outfit, pose, scale, view])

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

function BubbleTile({
  bubble,
  frame,
  scale
}: {
  bubble: PixelBubble
  frame: number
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
    pixelPeople.drawBubble(ctx, bubble, frame, 0, 0, scale)
  }, [bubble, frame, scale, size])

  return (
    <canvas
      ref={ref}
      className="rounded border border-border/40 bg-muted/40 dark:bg-secondary"
      style={{ width: size * scale, height: size * scale, imageRendering: 'pixelated' }}
    />
  )
}

function RosterGrid({ title, ids }: { title: string; ids: readonly string[] }): React.JSX.Element {
  return (
    <div className="space-y-2 bg-background p-2.5 text-foreground">
      <div className="flex items-baseline justify-between border-b border-border pb-1">
        <div className="text-sm font-semibold">
          {title} ({pixelPeople.artVersion})
        </div>
        <div className="font-mono text-2xs text-muted-foreground">
          icon 2x · portrait 2x · bust 1x · seated-R 2x · seated-front 2x
        </div>
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        {ids.map((id) => (
          <div
            key={id}
            className="flex flex-col gap-1 rounded-md border border-border bg-card px-1.5 py-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold">{id}</span>
              <span className="font-mono text-3xs text-muted-foreground">
                {(rosterData.roster as Record<string, { hairStyle: string }>)[id]?.hairStyle ?? ''}
              </span>
            </div>
            <div className="flex items-end gap-1">
              <PortraitTile id={id} kind="icon" scale={2} />
              <PortraitTile id={id} kind="portrait" scale={2} />
              <PortraitTile id={id} kind="bust" scale={1} />
              <SeatedTile id={id} pose="typing" view="right" scale={2} />
              <SeatedTile id={id} pose="typing" view="front" scale={2} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function OutfitsMatrix(): React.JSX.Element {
  return (
    <div className="space-y-2 bg-background p-3 text-foreground">
      <div className="flex items-baseline justify-between border-b border-border pb-1">
        <div className="text-sm font-semibold">
          Living Pixel Tower — 9 Composable Outfits Matrix ({pixelPeople.artVersion})
        </div>
        <div className="font-mono text-2xs text-muted-foreground">
          portrait 2x + seated-R 2x across R3 (glasses) · L2 (headphones) · N1 (bun) · E1 (cap)
        </div>
      </div>

      <div className="grid grid-cols-[54px_repeat(9,minmax(0,1fr))] items-center gap-1.5">
        <div className="font-mono text-3xs text-muted-foreground">char</div>
        {BOT_AVATAR_OUTFITS.map((oid) => (
          <div key={oid} className="text-center font-mono text-2xs font-semibold">
            {oid}
          </div>
        ))}

        {MATRIX_CHARS.map((cid) => (
          <div key={cid} className="contents">
            <div className="font-mono text-xs font-semibold">{cid}</div>
            {BOT_AVATAR_OUTFITS.map((oid) => (
              <div
                key={`${cid}-${oid}`}
                className="flex flex-col items-center gap-1 rounded border border-border bg-card p-1"
              >
                <div className="flex items-end gap-1">
                  <PortraitTile id={cid} outfit={oid} kind="portrait" scale={2} />
                  <SeatedTile id={cid} outfit={oid} pose="typing" view="right" scale={1} />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function PosesAndBubblesSheet(): React.JSX.Element {
  return (
    <div className="space-y-2 bg-background p-2.5 text-foreground">
      <div className="flex items-baseline justify-between border-b border-border pb-1">
        <div className="text-sm font-semibold">
          Living Pixel Tower — 10 Multi-Frame Poses &amp; 9 Status Bubbles ({pixelPeople.artVersion}
          )
        </div>
        <div className="font-mono text-2xs text-muted-foreground">
          E1 (side-R) + R3 (front) @ 2x · all frames · bubbles 16×16 @ 2x
        </div>
      </div>

      <div className="grid grid-cols-5 gap-1.5">
        {ALL_POSES.map((pose) => {
          const count = pixelPeople.poseFrames(pose)
          const frames = Array.from({ length: count }, (_, idx) => idx)
          return (
            <div
              key={pose}
              className="flex flex-col gap-1 rounded-md border border-border bg-card px-1.5 py-1.5"
            >
              <div className="flex items-baseline justify-between">
                <span className="font-mono text-xs font-semibold">{pose}</span>
                <span className="font-mono text-3xs text-muted-foreground">{count}f</span>
              </div>
              <div className="flex items-end gap-0.5">
                {frames.map((f) => (
                  <SeatedTile key={`s-${f}`} id="E1" pose={pose} frame={f} view="right" scale={2} />
                ))}
              </div>
              <div className="flex items-end gap-1 pt-0.5">
                <SeatedTile id="R3" pose={pose} frame={0} view="front" scale={1} />
                {count > 1 ? (
                  <SeatedTile id="R3" pose={pose} frame={1} view="front" scale={1} />
                ) : null}
                <SeatedTile id="N1" pose={pose} frame={0} view="right" scale={1} />
              </div>
            </div>
          )
        })}
      </div>

      <div className="rounded-md border border-border bg-card px-2.5 py-2">
        <div className="mb-1.5 font-mono text-2xs font-semibold text-muted-foreground">
          9 Status Bubbles (16×16 @ 2x — all animation frames, zero text letters)
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {ALL_BUBBLES.map((bubble) => {
            const count = pixelPeople.bubbleFrames(bubble)
            const frames = Array.from({ length: count }, (_, idx) => idx)
            return (
              <div key={bubble} className="flex flex-col items-center gap-0.5">
                <div className="flex items-center gap-1">
                  {frames.map((f) => (
                    <BubbleTile key={f} bubble={bubble} frame={f} scale={2} />
                  ))}
                </div>
                <span className="font-mono text-3xs text-muted-foreground">
                  {bubble} ({count}f)
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export const rosterLegacy = defineFixture({
  width: 1244,
  render: () => <RosterGrid title="Living Pixel Tower — 20 Legacy Characters" ids={LEGACY_IDS} />
})

export const rosterNew = defineFixture({
  width: 1244,
  render: () => <RosterGrid title="Living Pixel Tower — 12 New Characters" ids={NEW_IDS} />
})

export const outfitsMatrix = defineFixture({
  width: 1180,
  render: () => <OutfitsMatrix />
})

export const posesAndBubbles = defineFixture({
  width: 1252,
  render: () => <PosesAndBubblesSheet />
})
