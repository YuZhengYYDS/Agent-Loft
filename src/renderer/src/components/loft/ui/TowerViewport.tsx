import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type {
  CourierLayerHandle,
  FloorSceneHandle,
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
import type { TowerFloorView, TowerMemberView, TowerView } from '../tower-view-contract'
import { TowerFloorCanvas } from './TowerFloorCanvas'
import { buildCollabPlaybackPlan } from './tower-collab-runner'
import { ARRIVAL_HIGHLIGHT_DURATION_MS, diffTowerFloors } from './tower-floor-choreography'
import {
  nextSeatForArrowKey,
  nextSeatForPageKey,
  parseSeatTargetKey,
  seatTargetKey,
  type ArrowDirection,
  type PageDirection,
  type SeatFocusTarget
} from './tower-navigation'
import { useTowerFloorVirtualization, useTowerViewportSizing } from './use-tower-floor-visibility'

export type TowerViewportHandle = {
  scrollToFloor: (floor: number) => void
  focusSeat: (seatKey: string) => void
  playCollabEvent: (
    event: TowerCollabEvent,
    memberById: ReadonlyMap<string, TowerMemberView>
  ) => void
}

export type TowerViewportProps = {
  floors: readonly TowerFloorView[]
  teamCounts: TowerView['counts']
  scene: TowerSceneModule
  theme: 'light' | 'dark'
  animate: boolean
  selectedMemberId: string | null
  onSelectMember: (memberId: string) => void
  onSelectEmptySeat: (floor: number, seatIndex: number | 'commander') => void
  onSelectCommanderBoard: () => void
}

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
      teamCounts,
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
    const stackHostRef = useRef<HTMLDivElement | null>(null)
    const courierRef = useRef<CourierLayerHandle | null>(null)
    const floorElementsRef = useRef<Map<number, HTMLDivElement>>(new Map())
    const floorHandlesRef = useRef<Map<number, FloorSceneHandle>>(new Map())
    const seatButtonsRef = useRef<Map<string, HTMLButtonElement>>(new Map())
    const prevFloorsRef = useRef<readonly TowerFloorView[]>(floors)

    const [collapsedFloors, setCollapsedFloors] = useState<ReadonlySet<number>>(() => new Set())
    const [highlightedMemberIds, setHighlightedMemberIds] = useState<ReadonlySet<string>>(
      () => new Set()
    )

    const { containerWidth, dpr } = useTowerViewportSizing(scrollRef)
    const { mountedFloors, visibleFloors, ensureFloorsMounted } = useTowerFloorVirtualization(
      scrollRef,
      floorElementsRef,
      floors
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
    const initialOptionsRef = useRef(sceneOptions)
    initialOptionsRef.current = sceneOptions

    useEffect(() => {
      const host = stackHostRef.current
      if (!host) {
        return
      }
      const handle = scene.mountCourierLayer(host, initialOptionsRef.current)
      courierRef.current = handle
      return () => {
        handle.destroy()
        courierRef.current = null
      }
    }, [scene])

    useEffect(() => {
      courierRef.current?.update(sceneOptions)
    }, [sceneOptions])

    useLayoutEffect(() => {
      const prev = prevFloorsRef.current
      prevFloorsRef.current = floors
      if (prev === floors) {
        return
      }
      const diff = diffTowerFloors(prev, floors)
      let highlightTimer: number | null = null
      let raf1 = 0
      let raf2 = 0

      if (diff.addedRegularFloors.length > 0) {
        ensureFloorsMounted(diff.addedRegularFloors)
        if (animate) {
          const scroller = scrollRef.current
          if (scroller && scroller.scrollTop > 0) {
            scroller.scrollTop += diff.addedRegularFloors.length * floorCssHeight
          }
          setCollapsedFloors(new Set(diff.addedRegularFloors))
          raf1 = window.requestAnimationFrame(() => {
            raf2 = window.requestAnimationFrame(() => {
              setCollapsedFloors(new Set())
              for (const floor of diff.addedRegularFloors) {
                const handle = floorHandlesRef.current.get(floor)
                const arriving = diff.newlySeated.filter((entry) => entry.floor === floor)
                if (handle) {
                  void handle.playConstruction().then(() => {
                    for (const entry of arriving) {
                      void handle.playArrival(entry.seat)
                    }
                  })
                }
              }
            })
          })
        } else {
          setCollapsedFloors(new Set())
        }
      }

      if (diff.newlySeated.length > 0) {
        const addedSet = new Set(diff.addedRegularFloors)
        if (animate) {
          for (const entry of diff.newlySeated) {
            if (!addedSet.has(entry.floor)) {
              void floorHandlesRef.current.get(entry.floor)?.playArrival(entry.seat)
            }
          }
        }
        const ids = diff.newlySeated.map((entry) => entry.memberId)
        setHighlightedMemberIds((current) => new Set([...current, ...ids]))
        highlightTimer = window.setTimeout(() => {
          setHighlightedMemberIds((current) => {
            const next = new Set(current)
            for (const id of ids) {
              next.delete(id)
            }
            return next
          })
        }, ARRIVAL_HIGHLIGHT_DURATION_MS)
      }

      return () => {
        if (raf1) {
          window.cancelAnimationFrame(raf1)
        }
        if (raf2) {
          window.cancelAnimationFrame(raf2)
        }
        if (highlightTimer !== null) {
          window.clearTimeout(highlightTimer)
        }
      }
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- ensureFloorsMounted only touches state setter
    }, [animate, floorCssHeight, floors])

    const registerFloorElement = useCallback((floor: number, element: HTMLDivElement | null) => {
      if (element) {
        floorElementsRef.current.set(floor, element)
      } else {
        floorElementsRef.current.delete(floor)
      }
    }, [])

    const registerFloorHandle = useCallback((floor: number, handle: FloorSceneHandle | null) => {
      if (handle) {
        floorHandlesRef.current.set(floor, handle)
      } else {
        floorHandlesRef.current.delete(floor)
      }
    }, [])

    const registerSeatButton = useCallback((seatKey: string, element: HTMLButtonElement | null) => {
      if (element) {
        seatButtonsRef.current.set(seatKey, element)
      } else {
        seatButtonsRef.current.delete(seatKey)
      }
    }, [])

    const scrollToFloor = useCallback(
      (floor: number) => {
        const element = floorElementsRef.current.get(floor)
        if (!element) {
          return
        }
        ensureFloorsMounted([floor])
        element.scrollIntoView({ block: 'nearest', behavior: animate ? 'smooth' : 'auto' })
      },
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- ensureFloorsMounted only touches state setter
      [animate]
    )

    const focusSeat = useCallback(
      (key: string) => {
        const target = parseSeatTargetKey(key, floors)
        if (target) {
          scrollToFloor(target.floor)
        }
        seatButtonsRef.current.get(key)?.focus({ preventScroll: false })
      },
      [floors, scrollToFloor]
    )

    const handleSeatKeyDown = useCallback(
      (currentKey: string, event: React.KeyboardEvent<HTMLButtonElement>) => {
        const key = event.key
        const current = parseSeatTargetKey(currentKey, floors)
        if (!current) {
          return
        }
        let next: SeatFocusTarget | null = null
        if (
          key === 'ArrowLeft' ||
          key === 'ArrowRight' ||
          key === 'ArrowUp' ||
          key === 'ArrowDown'
        ) {
          next = nextSeatForArrowKey(floors, current, key as ArrowDirection)
        } else if (key === 'PageUp' || key === 'PageDown') {
          next = nextSeatForPageKey(floors, current, key as PageDirection)
        }
        if (!next) {
          return
        }
        event.preventDefault()
        scrollToFloor(next.floor)
        seatButtonsRef.current.get(seatTargetKey(next))?.focus({ preventScroll: false })
      },
      [floors, scrollToFloor]
    )

    const playCollabEvent = useCallback(
      (event: TowerCollabEvent, memberById: ReadonlyMap<string, TowerMemberView>) => {
        const plan = buildCollabPlaybackPlan(event, floors, memberById, scene.anchors)
        if (!plan) {
          return
        }
        if (plan.sourceFloor !== null && plan.sourceSeat !== null && plan.sourceCue) {
          floorHandlesRef.current.get(plan.sourceFloor)?.playCue(plan.sourceSeat, plan.sourceCue)
        }
        const triggerTarget = (): void => {
          if (plan.targetFloor !== null && plan.targetSeat !== null && plan.targetCue) {
            floorHandlesRef.current.get(plan.targetFloor)?.playCue(plan.targetSeat, plan.targetCue)
          }
        }
        if (plan.route && courierRef.current) {
          void courierRef.current.send(plan.route).then(triggerTarget)
        } else {
          triggerTarget()
        }
      },
      [floors, scene.anchors]
    )

    useImperativeHandle(ref, () => ({ scrollToFloor, focusSeat, playCollabEvent }), [
      focusSeat,
      playCollabEvent,
      scrollToFloor
    ])

    return (
      <div ref={scrollRef} className="tower-stage scrollbar-sleek min-h-0 px-3.5 py-3">
        <div
          ref={stackHostRef}
          className="relative mx-auto flex flex-col items-center"
          style={{ width: cssWidth }}
        >
          <TowerStrip
            kind="roof"
            scene={scene}
            options={sceneOptions}
            cssWidth={cssWidth}
            cssHeight={roofCssHeight}
          />
          {floors.map((floor) => {
            const collapsed = collapsedFloors.has(floor.floor)
            return (
              <TowerFloorCanvas
                key={`${floor.kind}-${floor.floor}`}
                floor={floor}
                teamCounts={teamCounts}
                scene={scene}
                options={sceneOptions}
                cssPxPerArtPx={cssScale}
                cssWidth={cssWidth}
                cssHeight={floorCssHeight}
                slotHeight={collapsed ? 0 : floorCssHeight}
                instantTransition={!animate}
                selectedMemberId={selectedMemberId}
                highlightedMemberIds={highlightedMemberIds}
                mounted={mountedFloors.has(floor.floor)}
                visible={visibleFloors.has(floor.floor)}
                registerFloorElement={registerFloorElement}
                registerFloorHandle={registerFloorHandle}
                registerSeatButton={registerSeatButton}
                onSeatKeyDown={handleSeatKeyDown}
                onSelectMember={onSelectMember}
                onSelectEmptySeat={onSelectEmptySeat}
                onSelectCommanderBoard={onSelectCommanderBoard}
              />
            )
          })}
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
