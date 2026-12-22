import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from 'react'
import type {
  SceneOptions,
  StripSceneHandle,
  TowerSceneModule
} from '../scene/tower-scene-contract'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  TOWER_GROUND_HEIGHT,
  TOWER_ROOF_HEIGHT
} from '../scene/tower-scene-contract'
import type { TowerFloorView } from '../tower-view-contract'
import { TowerFloorCanvas } from './TowerFloorCanvas'

export type TowerViewportHandle = {
  scrollToFloor: (floor: number) => void
}

export type TowerViewportProps = {
  floors: readonly TowerFloorView[]
  scene: TowerSceneModule
  theme: 'light' | 'dark'
  animate: boolean
  selectedMemberId: string | null
  onSelectMember: (memberId: string) => void
  onSelectEmptySeat: (floor: number, seatIndex: number | 'commander') => void
  onSelectCommanderBoard: () => void
}

const INITIAL_EAGER_FLOORS = 4
const STAGE_HORIZONTAL_PADDING = 28

function TowerStrip({
  kind,
  scene,
  options,
  cssWidth,
  cssHeight
}: {
  kind: 'roof' | 'ground'
  scene: TowerSceneModule
  options: SceneOptions
  cssWidth: number
  cssHeight: number
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const handleRef = useRef<StripSceneHandle | null>(null)
  const initialOptionsRef = useRef(options)
  initialOptionsRef.current = options

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    const handle =
      kind === 'roof'
        ? scene.mountRoof(canvas, initialOptionsRef.current)
        : scene.mountGround(canvas, initialOptionsRef.current)
    handleRef.current = handle
    return () => {
      handle.destroy()
      handleRef.current = null
    }
  }, [kind, scene])

  useEffect(() => {
    handleRef.current?.update(options)
  }, [options])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="tower-pixelated block shrink-0"
      style={{ width: cssWidth, height: cssHeight }}
    />
  )
}

export const TowerViewport = forwardRef<TowerViewportHandle, TowerViewportProps>(
  function TowerViewport(
    {
      floors,
      scene,
      theme,
      animate,
      selectedMemberId,
      onSelectMember,
      onSelectEmptySeat,
      onSelectCommanderBoard
    },
    ref
  ): React.JSX.Element {
    const scrollRef = useRef<HTMLDivElement | null>(null)
    const floorElementsRef = useRef<Map<number, HTMLDivElement>>(new Map())
    const [containerWidth, setContainerWidth] = useState(820)
    const [dpr, setDpr] = useState(() =>
      typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
    )

    // Eagerly mount top floors on first paint; IntersectionObserver updates both sets on scroll.
    const [mountedFloors, setMountedFloors] = useState<ReadonlySet<number>>(
      () => new Set(floors.slice(0, INITIAL_EAGER_FLOORS).map((floor) => floor.floor))
    )
    const [visibleFloors, setVisibleFloors] = useState<ReadonlySet<number>>(
      () => new Set(floors.slice(0, INITIAL_EAGER_FLOORS).map((floor) => floor.floor))
    )

    useEffect(() => {
      setMountedFloors((prev) => {
        const next = new Set(prev)
        for (const floor of floors.slice(0, INITIAL_EAGER_FLOORS)) {
          next.add(floor.floor)
        }
        return next
      })
    }, [floors])

    useEffect(() => {
      const container = scrollRef.current
      if (!container) {
        return
      }
      const updateSize = (): void => {
        const width = container.clientWidth
        if (width > 0) {
          setContainerWidth(width)
        }
        setDpr(window.devicePixelRatio || 1)
      }
      updateSize()
      const observer = new ResizeObserver(updateSize)
      observer.observe(container)
      window.addEventListener('resize', updateSize)
      return () => {
        observer.disconnect()
        window.removeEventListener('resize', updateSize)
      }
    }, [])

    useEffect(() => {
      const root = scrollRef.current
      if (!root || typeof IntersectionObserver === 'undefined') {
        return
      }
      const mountObserver = new IntersectionObserver(
        (entries) => {
          setMountedFloors((prev) => {
            let changed = false
            const next = new Set(prev)
            for (const entry of entries) {
              const floorNum = Number((entry.target as HTMLElement).dataset.towerFloor)
              if (!Number.isFinite(floorNum)) {
                continue
              }
              if (entry.isIntersecting && !next.has(floorNum)) {
                next.add(floorNum)
                changed = true
              } else if (!entry.isIntersecting && next.has(floorNum)) {
                next.delete(floorNum)
                changed = true
              }
            }
            return changed ? next : prev
          })
        },
        { root, rootMargin: '420px 0px', threshold: 0 }
      )

      const visibilityObserver = new IntersectionObserver(
        (entries) => {
          setVisibleFloors((prev) => {
            let changed = false
            const next = new Set(prev)
            for (const entry of entries) {
              const floorNum = Number((entry.target as HTMLElement).dataset.towerFloor)
              if (!Number.isFinite(floorNum)) {
                continue
              }
              if (entry.isIntersecting && !next.has(floorNum)) {
                next.add(floorNum)
                changed = true
              } else if (!entry.isIntersecting && next.has(floorNum)) {
                next.delete(floorNum)
                changed = true
              }
            }
            return changed ? next : prev
          })
        },
        { root, rootMargin: '0px', threshold: 0.05 }
      )

      for (const element of floorElementsRef.current.values()) {
        mountObserver.observe(element)
        visibilityObserver.observe(element)
      }
      return () => {
        mountObserver.disconnect()
        visibilityObserver.disconnect()
      }
    }, [floors])

    const registerFloorElement = useCallback((floor: number, element: HTMLDivElement | null) => {
      if (element) {
        floorElementsRef.current.set(floor, element)
      } else {
        floorElementsRef.current.delete(floor)
      }
    }, [])

    useImperativeHandle(
      ref,
      () => ({
        scrollToFloor(floor: number) {
          const element = floorElementsRef.current.get(floor)
          if (!element) {
            return
          }
          setMountedFloors((prev) => {
            if (prev.has(floor)) {
              return prev
            }
            const next = new Set(prev)
            next.add(floor)
            return next
          })
          element.scrollIntoView({
            block: 'nearest',
            behavior: animate ? 'smooth' : 'auto'
          })
        }
      }),
      [animate]
    )

    const availableWidth = Math.max(TOWER_FLOOR_WIDTH, containerWidth - STAGE_HORIZONTAL_PADDING)
    const pixelScale = Math.max(1, scene.pickPixelScale(availableWidth, dpr))
    const cssScale = pixelScale / dpr
    const cssWidth = Math.round(TOWER_FLOOR_WIDTH * cssScale)
    const floorCssHeight = Math.round(TOWER_FLOOR_HEIGHT * cssScale)
    const roofCssHeight = Math.round(TOWER_ROOF_HEIGHT * cssScale)
    const groundCssHeight = Math.round(TOWER_GROUND_HEIGHT * cssScale)

    const sceneOptions = useMemo<SceneOptions>(
      () => ({ theme, pixelScale, animate }),
      [theme, pixelScale, animate]
    )

    return (
      <div ref={scrollRef} className="tower-stage scrollbar-sleek min-h-0 px-3.5 py-3">
        <div className="relative mx-auto flex flex-col items-center" style={{ width: cssWidth }}>
          <TowerStrip
            kind="roof"
            scene={scene}
            options={sceneOptions}
            cssWidth={cssWidth}
            cssHeight={roofCssHeight}
          />
          {floors.map((floor) => (
            <TowerFloorCanvas
              key={`${floor.kind}-${floor.floor}`}
              floor={floor}
              scene={scene}
              options={sceneOptions}
              cssWidth={cssWidth}
              cssHeight={floorCssHeight}
              selectedMemberId={selectedMemberId}
              mounted={mountedFloors.has(floor.floor)}
              visible={visibleFloors.has(floor.floor)}
              registerFloorElement={registerFloorElement}
              onSelectMember={onSelectMember}
              onSelectEmptySeat={onSelectEmptySeat}
              onSelectCommanderBoard={onSelectCommanderBoard}
            />
          ))}
          <TowerStrip
            kind="ground"
            scene={scene}
            options={sceneOptions}
            cssWidth={cssWidth}
            cssHeight={groundCssHeight}
          />
        </div>
      </div>
    )
  }
)
