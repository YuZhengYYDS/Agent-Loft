import { useEffect, useRef, useState } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { towerScene } from './tower-scene'
import type { CommanderFloorScene, RegularFloorScene } from './tower-scene-contract'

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

const REFERENCE_COMMANDER: CommanderFloorScene = {
  kind: 'commander',
  floor: 2,
  commander: {
    memberId: 'sample-commander',
    person: { mascotId: 'R3', outfit: null },
    status: 'running',
    selected: false
  },
  board: { working: 3, needsInput: 1, failed: 0, completed: 1 }
}

function makeReferenceRegular(selectedIndex: number | null): RegularFloorScene {
  return {
    kind: 'regular',
    floor: 1,
    seats: [
      {
        memberId: 'sample-r01',
        person: { mascotId: 'L2', outfit: null },
        status: 'running',
        selected: selectedIndex === 0
      },
      null,
      {
        memberId: 'sample-r02',
        person: { mascotId: 'D1', outfit: null },
        status: 'running',
        selected: selectedIndex === 2
      },
      {
        memberId: 'sample-r03',
        person: { mascotId: 'N1', outfit: null },
        status: 'running',
        selected: selectedIndex === 3
      },
      {
        memberId: 'sample-r04',
        person: { mascotId: 'E1', outfit: null },
        status: 'needs-input',
        selected: selectedIndex === 4
      }
    ]
  }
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

function FullTower({
  selectedIndex = null,
  pixelScale = 3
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
  render: () => <FullTower pixelScale={3} />
})

export const reference1x = defineFixture({
  width: 280,
  render: () => <FullTower pixelScale={1} />
})

export const referenceSelected = defineFixture({
  width: 792,
  render: () => <FullTower selectedIndex={0} pixelScale={3} />
})

export const commanderFloor = defineFixture({
  width: 792,
  render: () => (
    <div className="inline-flex flex-col bg-background p-3">
      <FloorCanvas scene={REFERENCE_COMMANDER} pixelScale={3} />
    </div>
  )
})

export const regularFloor = defineFixture({
  width: 792,
  render: () => (
    <div className="inline-flex flex-col bg-background p-3">
      <FloorCanvas scene={makeReferenceRegular(null)} pixelScale={3} />
    </div>
  )
})
