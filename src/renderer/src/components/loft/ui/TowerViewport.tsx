import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type {
  CourierLayerHandle,
  FloorSceneHandle,
  SceneOptions,
  TowerSceneModule
} from '../scene/tower-scene-contract'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  TOWER_GROUND_HEIGHT,
  TOWER_ROOF_HEIGHT
} from '../scene/tower-scene-contract'
import type { TowerFloorView, TowerMemberView, TowerView } from '../tower-view-contract'
import { TowerFloorCanvas, TowerStrip, type CommanderBoardCounts } from './TowerFloorCanvas'
import { buildCollabPlaybackPlan, shouldPlayCollabLandingCue } from './tower-collab-runner'
import {
  floorContainsMember,
  floorHasAnyHighlight,
  mergeRenderedFloors
} from './tower-floor-choreography'
import {
  nextSeatForArrowKey,
  nextSeatForPageKey,
  parseSeatTargetKey,
  seatTargetKey,
  type ArrowDirection,
  type PageDirection,
  type SeatFocusTarget
} from './tower-navigation'
import { useTowerFloorChoreography } from './use-tower-floor-choreography'
import { useTowerFloorVirtualization, useTowerViewportSizing } from './use-tower-floor-visibility'

export type TowerViewportHandle = {
  scrollToFloor: (floor: number) => void
  focusSeat: (seatKey: string, preventScroll?: boolean) => boolean
  navigateFromSeat: (startSeatKey: string, key: ArrowDirection | PageDirection) => boolean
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
  eventAnimations?: boolean
  selectedMemberId: string | null
  onSelectMember: (memberId: string) => void
  onSelectEmptySeat: (floor: number, seatIndex: number | 'commander') => void
  onSelectCommanderBoard: () => void
}

const STAGE_HORIZONTAL_PADDING = 28
const EMPTY_HIGHLIGHTS: ReadonlySet<string> = new Set()

export const TowerViewport = forwardRef<TowerViewportHandle, TowerViewportProps>(
  function TowerViewport(
    {
      floors,
      teamCounts,
      scene,
      theme,
      animate,
      eventAnimations = true,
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
    const mountedRef = useRef(true)
    const floorsRef = useRef(floors)
    floorsRef.current = floors
    const animateRef = useRef(animate)
    animateRef.current = animate
    const eventAnimationsRef = useRef(eventAnimations)
    eventAnimationsRef.current = eventAnimations
    const collabFlightEpochRef = useRef(0)

    useEffect(() => {
      mountedRef.current = true
      return () => {
        collabFlightEpochRef.current += 1
        mountedRef.current = false
      }
    }, [])

    const effectiveCourierAnimate = animate && eventAnimations
    useEffect(() => {
      if (!effectiveCourierAnimate) {
        collabFlightEpochRef.current += 1
      }
    }, [effectiveCourierAnimate])

    const commanderCounts = useMemo<CommanderBoardCounts>(
      () => ({
        working: teamCounts.working,
        needsInput: teamCounts.needsInput,
        failed: teamCounts.failed
      }),
      [teamCounts.failed, teamCounts.needsInput, teamCounts.working]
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

    const { expandingFloors, contractingFloors, highlightedMemberIds } = useTowerFloorChoreography({
      floors,
      animate,
      floorCssHeight,
      scrollRef,
      floorHandlesRef,
      ensureFloorsMounted
    })

    const sceneOptions = useMemo<SceneOptions>(
      () => ({ theme, pixelScale, animate }),
      [theme, pixelScale, animate]
    )
    const courierOptions = useMemo<SceneOptions>(
      () => ({ theme, pixelScale, animate: effectiveCourierAnimate }),
      [effectiveCourierAnimate, pixelScale, theme]
    )
    const initialCourierOptionsRef = useRef(courierOptions)
    initialCourierOptionsRef.current = courierOptions

    useEffect(() => {
      const host = stackHostRef.current
      if (!host) {
        return
      }
      const handle = scene.mountCourierLayer(host, initialCourierOptionsRef.current)
      courierRef.current = handle
      return () => {
        handle.destroy()
        courierRef.current = null
      }
    }, [scene])

    useEffect(() => {
      courierRef.current?.update(courierOptions)
    }, [courierOptions])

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
      (key: string, preventScroll = false): boolean => {
        const target = parseSeatTargetKey(key, floorsRef.current)
        if (!target) {
          return false
        }
        if (!preventScroll) {
          scrollToFloor(target.floor)
        }
        const button = seatButtonsRef.current.get(key)
        if (!button) {
          return false
        }
        button.focus({ preventScroll })
        return true
      },
      [scrollToFloor]
    )

    const navigateFromSeat = useCallback(
      (startSeatKey: string, key: ArrowDirection | PageDirection): boolean => {
        const liveFloors = floorsRef.current
        const current = parseSeatTargetKey(startSeatKey, liveFloors)
        if (!current) {
          return false
        }
        const next =
          key === 'PageUp' || key === 'PageDown'
            ? nextSeatForPageKey(liveFloors, current, key)
            : nextSeatForArrowKey(liveFloors, current, key)
        const target = next ?? current
        return focusSeat(seatTargetKey(target))
      },
      [focusSeat]
    )

    const handleSeatKeyDown = useCallback(
      (currentKey: string, event: React.KeyboardEvent<HTMLButtonElement>) => {
        const key = event.key
        const liveFloors = floorsRef.current
        const current = parseSeatTargetKey(currentKey, liveFloors)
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
          next = nextSeatForArrowKey(liveFloors, current, key as ArrowDirection)
        } else if (key === 'PageUp' || key === 'PageDown') {
          next = nextSeatForPageKey(liveFloors, current, key as PageDirection)
        }
        if (!next) {
          return
        }
        event.preventDefault()
        scrollToFloor(next.floor)
        seatButtonsRef.current.get(seatTargetKey(next))?.focus({ preventScroll: false })
      },
      [scrollToFloor]
    )

    const playCollabEvent = useCallback(
      (event: TowerCollabEvent, memberById: ReadonlyMap<string, TowerMemberView>) => {
        if (!mountedRef.current || !animateRef.current || !eventAnimationsRef.current) {
          return
        }
        const plan = buildCollabPlaybackPlan(event, floorsRef.current, memberById, scene.anchors)
        if (!plan) {
          return
        }
        const flightEpoch = collabFlightEpochRef.current
        if (plan.sourceFloor !== null && plan.sourceSeat !== null && plan.sourceCue) {
          floorHandlesRef.current.get(plan.sourceFloor)?.playCue(plan.sourceSeat, plan.sourceCue)
        }
        const triggerTarget = (): void => {
          if (
            collabFlightEpochRef.current !== flightEpoch ||
            !mountedRef.current ||
            !animateRef.current ||
            !eventAnimationsRef.current
          ) {
            return
          }
          if (!shouldPlayCollabLandingCue(plan, floorsRef.current)) {
            return
          }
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
      [scene.anchors]
    )

    useImperativeHandle(
      ref,
      () => ({ scrollToFloor, focusSeat, navigateFromSeat, playCollabEvent }),
      [focusSeat, navigateFromSeat, playCollabEvent, scrollToFloor]
    )

    const renderedFloors = useMemo(
      () => mergeRenderedFloors(floors, contractingFloors),
      [contractingFloors, floors]
    )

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
            visible={floors.length > 0 && visibleFloors.has(floors[0].floor)}
            cssWidth={cssWidth}
            cssHeight={roofCssHeight}
          />
          {renderedFloors.map(({ floor, contracting, contractPhase }) => {
            const isExpandingInitial = !contracting && expandingFloors.has(floor.floor)
            const isContractingHold = contracting && contractPhase === 'hold'
            const isContractingCollapse = contracting && contractPhase === 'collapse'
            const slotHeight = isExpandingInitial || isContractingCollapse ? 0 : floorCssHeight
            // Frame-0 states commit without transition so expansion goes strictly 0->full and contraction goes strictly full->0.
            const instantTransition = !animate || isExpandingInitial || isContractingHold
            const floorSelectedId = floorContainsMember(floor, selectedMemberId)
              ? selectedMemberId
              : null
            const floorHighlights = floorHasAnyHighlight(floor, highlightedMemberIds)
              ? highlightedMemberIds
              : EMPTY_HIGHLIGHTS
            return (
              <TowerFloorCanvas
                key={`${floor.kind}-${floor.floor}`}
                floor={floor}
                commanderCounts={floor.kind === 'commander' ? commanderCounts : null}
                scene={scene}
                options={sceneOptions}
                cssPxPerArtPx={cssScale}
                cssWidth={cssWidth}
                cssHeight={floorCssHeight}
                slotHeight={slotHeight}
                instantTransition={instantTransition}
                contracting={contracting}
                selectedMemberId={floorSelectedId}
                highlightedMemberIds={floorHighlights}
                mounted={contracting || mountedFloors.has(floor.floor)}
                visible={!contracting && visibleFloors.has(floor.floor)}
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
            visible={floors.length > 0 && visibleFloors.has(floors.at(-1)!.floor)}
            cssWidth={cssWidth}
            cssHeight={groundCssHeight}
          />
        </div>
      </div>
    )
  }
)
