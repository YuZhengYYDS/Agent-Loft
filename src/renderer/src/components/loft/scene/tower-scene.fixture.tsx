import { useEffect, useRef, useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { renderFloorSnapshot, towerScene } from './tower-scene'
import type { CommanderFloorScene, FloorScene, RegularFloorScene } from './tower-scene-contract'
import {
  COMMANDER_5F,
  MULTI_STATUS_COMMANDER,
  MULTI_STATUS_REGULAR,
  REFERENCE_COMMANDER,
  makeReferenceRegular,
  makeVariantFloor
} from './tower-scene-fixture-data'
import type { MotionOverlay } from './tower-scene-motion'

const AMBIENT_REGULAR_1F = makeVariantFloor(1)

function useFixtureTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
      ? 'dark'
      : 'light'
  )

  useEffect(() => {
    const sync = (): void => {
      setTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light')
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  return theme
}

function StripCanvas({
  kind,
  pixelScale
}: {
  kind: 'roof' | 'ground'
  pixelScale: number
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const theme = useFixtureTheme()

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) {
      return
    }
    const opts = { theme, pixelScale, animate: false }
    const handle =
      kind === 'roof' ? towerScene.mountRoof(canvas, opts) : towerScene.mountGround(canvas, opts)
    return () => handle.destroy()
  }, [kind, pixelScale, theme])

  return <canvas ref={ref} />
}

function FloorCanvas({
  scene,
  pixelScale
}: {
  scene: CommanderFloorScene | RegularFloorScene
  pixelScale: number
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const theme = useFixtureTheme()

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) {
      return
    }
    const handle = towerScene.mountFloor(canvas, scene, { theme, pixelScale, animate: false })
    return () => handle.destroy()
  }, [pixelScale, scene, theme])

  return <canvas ref={ref} />
}

function SnapshotFloorCanvas({
  scene,
  pixelScale,
  tick,
  motion = null
}: {
  scene: FloorScene
  pixelScale: number
  tick: number
  motion?: MotionOverlay | null
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const theme = useFixtureTheme()

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) {
      return
    }
    renderFloorSnapshot(canvas, scene, { theme, pixelScale, animate: tick > 0 }, tick, motion)
  }, [motion, pixelScale, scene, theme, tick])

  return <canvas ref={ref} />
}

function FullTower({
  selectedIndex = null,
  pixelScale = 2
}: {
  selectedIndex?: number | null
  pixelScale?: number
}): React.JSX.Element {
  const regularScene = makeReferenceRegular(selectedIndex)
  return (
    <div className="inline-flex flex-col bg-background p-3">
      <StripCanvas kind="roof" pixelScale={pixelScale} />
      <FloorCanvas scene={REFERENCE_COMMANDER} pixelScale={pixelScale} />
      <FloorCanvas scene={regularScene} pixelScale={pixelScale} />
      <StripCanvas kind="ground" pixelScale={pixelScale} />
    </div>
  )
}

export const reference = defineFixture({
  width: 792,
  render: () => <FullTower pixelScale={2} />
})

export const referenceSelected = defineFixture({
  width: 792,
  render: () => <FullTower selectedIndex={0} pixelScale={2} />
})

export const multiStatus = defineFixture({
  width: 792,
  render: () => (
    <div className="inline-flex flex-col bg-background p-3">
      <StripCanvas kind="roof" pixelScale={2} />
      <FloorCanvas scene={MULTI_STATUS_COMMANDER} pixelScale={2} />
      <FloorCanvas scene={MULTI_STATUS_REGULAR} pixelScale={2} />
      <StripCanvas kind="ground" pixelScale={2} />
    </div>
  )
})

export const variants = defineFixture({
  width: 392,
  render: () => (
    <div className="inline-flex flex-col bg-background p-1">
      <StripCanvas kind="roof" pixelScale={1} />
      <FloorCanvas scene={COMMANDER_5F} pixelScale={1} />
      <FloorCanvas scene={makeVariantFloor(4)} pixelScale={1} />
      <FloorCanvas scene={makeVariantFloor(3)} pixelScale={1} />
      <FloorCanvas scene={makeVariantFloor(2)} pixelScale={1} />
      <FloorCanvas scene={AMBIENT_REGULAR_1F} pixelScale={1} />
      <StripCanvas kind="ground" pixelScale={1} />
    </div>
  )
})

export const ambientFrames = defineFixture({
  width: 1200,
  render: () => (
    <div className="space-y-2 bg-background p-3 text-foreground">
      <div className="flex items-baseline justify-between border-b border-border pb-1">
        <div className="text-sm font-semibold">
          M3 Ambient Motion Snapshots (10 fps clock: tick 0 · tick 18 · tick 36)
        </div>
        <div className="font-mono text-2xs text-muted-foreground">
          clouds drift · plants sway · mug steam · 1F cat breath/tail/puff · completed cheer→idle
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[0, 18, 36].map((t) => (
          <div key={`r-${t}`} className="flex flex-col gap-1">
            <span className="font-mono text-2xs text-muted-foreground">1F Regular · tick={t}</span>
            <SnapshotFloorCanvas scene={AMBIENT_REGULAR_1F} pixelScale={1} tick={t} />
          </div>
        ))}
        {[0, 18, 36].map((t) => (
          <div key={`c-${t}`} className="flex flex-col gap-1">
            <span className="font-mono text-2xs text-muted-foreground">
              2F Commander · tick={t}
            </span>
            <SnapshotFloorCanvas scene={REFERENCE_COMMANDER} pixelScale={1} tick={t} />
          </div>
        ))}
      </div>
    </div>
  )
})

const MOTION_STORYBOARD: readonly [string, MotionOverlay][] = [
  ['Construction 1/4: room shell reveal', { kind: 'construction', step: 1 }],
  ['Construction 2/4: wall decor settle', { kind: 'construction', step: 6 }],
  ['Construction 3/4: staggered desks', { kind: 'construction', step: 10 }],
  ['Construction 4/4: complete live floor', { kind: 'construction', step: 15 }],
  ['Arrival 1/3: elevator door open', { kind: 'arrival', seat: 3, step: 1 }],
  ['Arrival 2/3: walking across aisle', { kind: 'arrival', seat: 3, step: 5 }],
  ['Arrival 3/3: seated + welcome glow', { kind: 'arrival', seat: 3, step: 10 }]
]

export const constructionSteps = defineFixture({
  width: 1200,
  render: () => (
    <div className="space-y-2 bg-background p-3 text-foreground">
      <div className="flex items-baseline justify-between border-b border-border pb-1">
        <div className="text-sm font-semibold">
          M3 Zero-Stretch Storyboard: playConstruction() &amp; playArrival(seat)
        </div>
        <div className="font-mono text-2xs text-muted-foreground">
          4 construction phases (clip reveal → decor → staggered desks → live) · 3 arrival steps
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {MOTION_STORYBOARD.map(([label, motion]) => (
          <div key={label} className="flex flex-col gap-1">
            <span className="font-mono text-2xs text-muted-foreground">{label}</span>
            <SnapshotFloorCanvas
              scene={AMBIENT_REGULAR_1F}
              pixelScale={1}
              tick={12}
              motion={motion}
            />
          </div>
        ))}
      </div>
    </div>
  )
})

export const commanderFloor = defineFixture({
  width: 792,
  render: () => (
    <div className="inline-flex flex-col bg-background p-3">
      <FloorCanvas scene={REFERENCE_COMMANDER} pixelScale={2} />
    </div>
  )
})

export const regularFloor = defineFixture({
  width: 792,
  render: () => (
    <div className="inline-flex flex-col bg-background p-3">
      <FloorCanvas scene={makeReferenceRegular(null)} pixelScale={2} />
    </div>
  )
})
