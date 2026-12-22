// Shared canvas wrappers for Living Pixel Tower visual fixtures.
import { useEffect, useRef, useState } from 'react'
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
import { REFERENCE_COMMANDER, makeReferenceRegular } from './tower-scene-fixture-data'
import type { MotionOverlay } from './tower-scene-motion'

export function useFixtureTheme(): 'light' | 'dark' {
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

export function StripCanvas({
  kind,
  pixelScale,
  themeOverride
}: {
  kind: 'roof' | 'ground'
  pixelScale: number
  themeOverride?: 'light' | 'dark'
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement | null>(null)
  const detectedTheme = useFixtureTheme()
  const theme = themeOverride ?? detectedTheme

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) {
      return
    }
    const opts = { theme, pixelScale, devicePixelRatio: 1, animate: false }
    const handle =
      kind === 'roof' ? towerScene.mountRoof(canvas, opts) : towerScene.mountGround(canvas, opts)
    return () => handle.destroy()
  }, [kind, pixelScale, theme])

  return <canvas ref={ref} />
}

export function FloorCanvas({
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
    const handle = towerScene.mountFloor(canvas, scene, {
      theme,
      pixelScale,
      devicePixelRatio: 1,
      animate: false
    })
    return () => handle.destroy()
  }, [pixelScale, scene, theme])

  return <canvas ref={ref} />
}

export function SnapshotFloorCanvas({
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
    renderFloorSnapshot(
      canvas,
      scene,
      { theme, pixelScale, devicePixelRatio: 1, animate: tick > 0 },
      tick,
      motion,
      cues
    )
  }, [cues, motion, pixelScale, scene, theme, tick])

  return <canvas ref={ref} />
}

export function CollabPanel({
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

export function FullTower({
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
