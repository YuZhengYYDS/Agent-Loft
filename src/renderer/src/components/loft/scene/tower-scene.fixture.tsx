import { defineFixture } from '../../../component-fixtures/component-fixture'
import { towerScene } from './tower-scene'
import { TOWER_FLOOR_HEIGHT, TOWER_ROOF_HEIGHT, type CourierRoute } from './tower-scene-contract'
import type { ActiveCue } from './tower-scene-cues'
import {
  CollabPanel,
  FloorCanvas,
  FullTower,
  SnapshotFloorCanvas,
  StripCanvas
} from './tower-scene-fixture-canvases'
import {
  COMMANDER_5F,
  HELP_CUE_COMMANDER,
  HELP_CUE_REGULAR,
  MULTI_STATUS_COMMANDER,
  MULTI_STATUS_REGULAR,
  REFERENCE_COMMANDER,
  makeReferenceRegular,
  makeVariantFloor
} from './tower-scene-fixture-data'
import type { MotionOverlay } from './tower-scene-motion'

const AMBIENT_REGULAR_1F = makeVariantFloor(1)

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

const MOTION_STORYBOARD: readonly [string, MotionOverlay | null][] = [
  ['Construction 1/4: full empty room shell', { kind: 'construction', step: 1 }],
  ['Construction 2/4: decor settle (no people)', { kind: 'construction', step: 6 }],
  ['Construction 3/4: empty desks stagger (no people)', { kind: 'construction', step: 10 }],
  ['Construction 4/4: complete live floor', null],
  ['Arrival 1/3: elevator door open', { kind: 'arrival', seat: 3, step: 1 }],
  ['Arrival 2/3: walking across aisle', { kind: 'arrival', seat: 3, step: 5 }],
  ['Arrival 3/3: seated + welcome glow', { kind: 'arrival', seat: 3, step: 10 }]
]

const HELP_BEFORE_CUES: readonly ActiveCue[] = [{ seat: 0, cue: 'letter-out', step: 3 }]

const HELP_AFTER_REGULAR_CUES: readonly ActiveCue[] = [
  { seat: 0, cue: 'help', step: 4 },
  { seat: 2, cue: 'help', step: 9 },
  { seat: 3, cue: 'help', step: 5 },
  { seat: 4, cue: 'help', step: 10 }
]

const HELP_AFTER_COMMANDER_CUES: readonly ActiveCue[] = [
  { seat: 'commander', cue: 'help', step: 4 }
]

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

export const helpCueCompare = defineFixture({
  width: 820,
  render: () => (
    <div className="space-y-2 bg-background p-3 text-foreground">
      <div className="flex items-baseline justify-between border-b border-border pb-1">
        <div className="text-sm font-semibold">
          SceneCue &apos;help&apos; vs Yellow &apos;?&apos; (needs-input) — Before vs After
        </div>
        <div className="font-mono text-2xs text-muted-foreground">
          S0: help only · S1: yellow ? only · S2/S4/Cmd: yellow ? + help side-by-side · S3: help
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-2xs text-muted-foreground">
            Before: plain letter-out on S0 (no help cue)
          </span>
          <SnapshotFloorCanvas
            scene={HELP_CUE_COMMANDER}
            pixelScale={1}
            tick={12}
            cues={undefined}
          />
          <SnapshotFloorCanvas
            scene={HELP_CUE_REGULAR}
            pixelScale={1}
            tick={12}
            cues={HELP_BEFORE_CUES}
          />
        </div>
        <div className="flex flex-col gap-1">
          <span className="font-mono text-2xs text-muted-foreground">
            After: sky-blue/teal &apos;help&apos; cue (2.0s) vs yellow ?
          </span>
          <SnapshotFloorCanvas
            scene={HELP_CUE_COMMANDER}
            pixelScale={1}
            tick={12}
            cues={HELP_AFTER_COMMANDER_CUES}
          />
          <SnapshotFloorCanvas
            scene={HELP_CUE_REGULAR}
            pixelScale={1}
            tick={12}
            cues={HELP_AFTER_REGULAR_CUES}
          />
        </div>
      </div>
    </div>
  )
})

export const helpCueCleanFloors = defineFixture({
  width: 392,
  render: () => (
    <div className="inline-flex flex-col bg-background">
      <SnapshotFloorCanvas
        scene={HELP_CUE_COMMANDER}
        pixelScale={1}
        tick={12}
        cues={HELP_AFTER_COMMANDER_CUES}
      />
      <SnapshotFloorCanvas
        scene={HELP_CUE_REGULAR}
        pixelScale={1}
        tick={12}
        cues={HELP_AFTER_REGULAR_CUES}
      />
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

export const nightExteriorCompare = defineFixture({
  width: 860,
  render: () => (
    <div className="space-y-3 bg-background p-4 text-foreground">
      <div className="flex items-baseline justify-between border-b border-border pb-1.5">
        <div className="text-sm font-semibold">
          Roof &amp; Ground Exterior Strips: Light (Day) vs Dark (Evening Dusk)
        </div>
        <div className="font-mono text-2xs text-muted-foreground">
          terracotta-plum roof · warm skylight glow · dusk slate-stone plinth · warm stoop threshold
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-card p-2.5">
          <span className="self-start font-mono text-2xs text-muted-foreground">
            Light Theme (Day)
          </span>
          <StripCanvas kind="roof" pixelScale={1} themeOverride="light" />
          <StripCanvas kind="ground" pixelScale={1} themeOverride="light" />
        </div>
        <div className="flex flex-col items-center gap-2 rounded-md border border-border bg-card p-2.5">
          <span className="self-start font-mono text-2xs text-muted-foreground">
            Dark Theme (Dusk)
          </span>
          <StripCanvas kind="roof" pixelScale={1} themeOverride="dark" />
          <StripCanvas kind="ground" pixelScale={1} themeOverride="dark" />
        </div>
      </div>
    </div>
  )
})
