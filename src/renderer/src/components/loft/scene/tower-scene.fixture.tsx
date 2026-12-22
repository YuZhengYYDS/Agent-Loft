import { useEffect, useRef, useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { renderFloorSnapshot, towerScene } from './tower-scene'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  TOWER_GROUND_HEIGHT,
  TOWER_ROOF_HEIGHT,
  type CommanderFloorScene,
  type CourierRoute,
  type FloorScene,
  type RegularFloorScene
} from './tower-scene-contract'
import { drawCourierOnCanvas } from './tower-scene-courier'
import type { ActiveCue } from './tower-scene-cues'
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
  motion = null,
  cues
}: {
  scene: FloorScene
  pixelScale: number
  tick: number
  motion?: MotionOverlay | null
  cues?: readonly ActiveCue[]
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const theme = useFixtureTheme()

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) {
      return
    }
    renderFloorSnapshot(canvas, scene, { theme, pixelScale, animate: tick > 0 }, tick, motion, cues)
  }, [cues, motion, pixelScale, scene, theme, tick])

  return <canvas ref={ref} />
}

const LETTER_DOWN_ROUTE: CourierRoute = {
  kind: 'letter',
  from: {
    x: towerScene.anchors.commanderSeat.desk.x,
    y: TOWER_ROOF_HEIGHT + towerScene.anchors.commanderSeat.desk.y
  },
  to: {
    x: towerScene.anchors.regularSeats[4].desk.x,
    y: TOWER_ROOF_HEIGHT + TOWER_FLOOR_HEIGHT + towerScene.anchors.regularSeats[4].desk.y
  }
}

const FILE_UP_ROUTE: CourierRoute = {
  kind: 'file',
  from: LETTER_DOWN_ROUTE.to,
  to: LETTER_DOWN_ROUTE.from
}

function CollabPanel({
  label,
  route,
  progress,
  cmdCues,
  regCues
}: {
  label: string
  route?: CourierRoute
  progress?: number
  cmdCues?: readonly ActiveCue[]
  regCues?: readonly ActiveCue[]
}): React.JSX.Element {
  const overlayRef = useRef<HTMLCanvasElement | null>(null)
  const theme = useFixtureTheme()
  const totalH = TOWER_ROOF_HEIGHT + TOWER_FLOOR_HEIGHT * 2 + TOWER_GROUND_HEIGHT

  useEffect(() => {
    const canvas = overlayRef.current
    if (!canvas) {
      return
    }
    canvas.width = TOWER_FLOOR_WIDTH
    canvas.height = totalH
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (route && progress !== undefined) {
      drawCourierOnCanvas(ctx, route, progress, 1, theme)
    }
  }, [progress, route, theme, totalH])

  return (
    <div className="flex flex-col gap-1">
      <span className="font-mono text-2xs text-muted-foreground">{label}</span>
      <div className="relative inline-flex flex-col" style={{ width: TOWER_FLOOR_WIDTH }}>
        <StripCanvas kind="roof" pixelScale={1} />
        <SnapshotFloorCanvas scene={REFERENCE_COMMANDER} pixelScale={1} tick={12} cues={cmdCues} />
        <SnapshotFloorCanvas
          scene={makeReferenceRegular(null)}
          pixelScale={1}
          tick={12}
          cues={regCues}
        />
        <StripCanvas kind="ground" pixelScale={1} />
        <canvas
          ref={overlayRef}
          className="pointer-events-none absolute inset-0"
          style={{ width: TOWER_FLOOR_WIDTH, height: totalH, imageRendering: 'pixelated' }}
        />
      </div>
    </div>
  )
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

const MOTION_STORYBOARD: readonly [string, MotionOverlay | null][] = [
  ['Construction 1/4: full empty room shell', { kind: 'construction', step: 1 }],
  ['Construction 2/4: decor settle (no people)', { kind: 'construction', step: 6 }],
  ['Construction 3/4: empty desks stagger (no people)', { kind: 'construction', step: 10 }],
  ['Construction 4/4: complete live floor', null],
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
          4 construction phases (empty shell → decor → empty desks, no people → live) · 3 arrival
          steps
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

export const collabStory = defineFixture({
  width: 1200,
  render: () => (
    <div className="space-y-2 bg-background p-2.5 text-foreground">
      <div className="flex items-baseline justify-between border-b border-border pb-1">
        <div className="text-sm font-semibold">
          M5 Event-Driven Collaboration: mountCourierLayer &amp; playCue Storyboard
        </div>
        <div className="font-mono text-2xs text-muted-foreground">
          1. depart 2F · 2. shaft down · 3. land + letter-in · 4. file up shaft · 5. celebrate burst
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <CollabPanel
          label="1/5 Depart 2F Commander (letter-out + courier)"
          route={LETTER_DOWN_ROUTE}
          progress={0.16}
          cmdCues={[{ seat: 'commander', cue: 'letter-out', step: 3 }]}
        />
        <CollabPanel
          label="2/5 Ride Elevator Column Down (x=360)"
          route={LETTER_DOWN_ROUTE}
          progress={0.5}
        />
        <CollabPanel
          label="3/5 Land at 1F Seat 4 (letter-in sparkle)"
          route={LETTER_DOWN_ROUTE}
          progress={0.94}
          regCues={[{ seat: 4, cue: 'letter-in', step: 5 }]}
        />
        <CollabPanel
          label="4/5 Return File Up Elevator (file-out + shaft)"
          route={FILE_UP_ROUTE}
          progress={0.52}
          regCues={[{ seat: 4, cue: 'file-out', step: 3 }]}
        />
        <CollabPanel
          label="5/5 Celebrate Burst Cue (Commander & 1F)"
          cmdCues={[
            { seat: 'commander', cue: 'file-in', step: 5 },
            { seat: 'commander', cue: 'celebrate', step: 5 }
          ]}
          regCues={[{ seat: 4, cue: 'celebrate', step: 5 }]}
        />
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
