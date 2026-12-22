import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type {
  CourierLayerHandle,
  FloorSceneHandle,
  SceneOptions,
  TowerSceneModule
} from '../scene/tower-scene-contract'
import type { TowerFloorView, TowerMemberView, TowerView } from '../tower-view-contract'
import { TowerFloorCanvas, type CommanderBoardCounts } from './TowerFloorCanvas'
import { TowerStrip } from './TowerStrip'
import { buildCollabPlaybackPlan, shouldPlayCollabLandingCue } from './tower-collab-runner'
import {
  floorContainsMember,
  floorHasAnyHighlight,
  floorStableKey,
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
import type { FloorSlotAnimation } from './tower-floor-motion'
import { computeTowerViewportMetrics } from './tower-ui-helpers'
import { resolveTowerVerticalScrollRoot, useTowerVerticalScrollRoot } from './tower-scroll-root'
import { setMapEntry, useTowerActiveLocate } from './use-tower-active-locate'
import { useTowerFloorChoreography } from './use-tower-floor-choreography'
import { useTowerFloorVirtualization, useTowerViewportSizing } from './use-tower-floor-visibility'

export type TowerViewportHandle = {
  scrollToFloor: (floor: number, memberId?: string | null) => void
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
    const stageInnerRef = useRef<HTMLDivElement | null>(null)
    const stackHostRef = useRef<HTMLDivElement | null>(null)
    const courierRef = useRef<CourierLayerHandle | null>(null)
    const floorElementsRef = useRef<Map<string, HTMLDivElement>>(new Map())
    const contractingElementsRef = useRef<Map<number, HTMLDivElement>>(new Map())
    const floorHandlesRef = useRef<Map<number, FloorSceneHandle>>(new Map())
    const activeAnimsRef = useRef<Map<number, FloorSlotAnimation>>(new Map())
    const seatButtonsRef = useRef<Map<string, HTMLButtonElement>>(new Map())
    const mountedRef = useRef(true)
    const floorsRef = useRef(floors)
    const animateRef = useRef(animate)
    const eventAnimationsRef = useRef(eventAnimations)
    const collabFlightEpochRef = useRef(0)

    useEffect(() => {
      floorsRef.current = floors
      animateRef.current = animate
      eventAnimationsRef.current = eventAnimations
    }, [animate, eventAnimations, floors])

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

    const scrollRootKind = useTowerVerticalScrollRoot(scrollRef)
    const { stageInnerWidth, dpr } = useTowerViewportSizing(scrollRef, stageInnerRef)
    const { mountedFloors, visibleFloors, ensureFloorsMounted, isFloorMounted } =
      useTowerFloorVirtualization(scrollRef, floorElementsRef, floors, scrollRootKind)
    const { pixelScale, cssScale, cssWidth, floorCssHeight, roofCssHeight, groundCssHeight } =
      computeTowerViewportMetrics(stageInnerWidth, dpr, scene.pickPixelScale)
    const hasActiveFloorAnimations = useCallback(() => activeAnimsRef.current.size > 0, [])
    const {
      locateFloor: scrollToFloor,
      notifyProgrammaticScroll,
      callbacks: locateCallbacks
    } = useTowerActiveLocate({
      scrollRef,
      scrollRootKind,
      floorElementsRef,
      floorsRef,
      ensureFloorsMounted,
      isFloorMounted,
      animate,
      hasActiveAnimations: hasActiveFloorAnimations
    })

    const { contractingFloors, constructingFloors, highlightedMemberIds } =
      useTowerFloorChoreography({
        floors,
        animate,
        floorCssHeight,
        scrollRef,
        stackHostRef,
        scrollRootKind,
        floorElementsRef,
        contractingElementsRef,
        floorHandlesRef,
        activeAnimsRef,
        ensureFloorsMounted,
        locateCallbacks
      })

    const sceneOptions = useMemo<SceneOptions>(
      () => ({ theme, pixelScale, devicePixelRatio: dpr, animate }),
      [theme, pixelScale, dpr, animate]
    )
    const courierOptions = useMemo<SceneOptions>(
      () => ({ theme, pixelScale, devicePixelRatio: dpr, animate: effectiveCourierAnimate }),
      [effectiveCourierAnimate, pixelScale, dpr, theme]
    )
    const initialCourierOptionsRef = useRef(courierOptions)

    useEffect(() => {
      initialCourierOptionsRef.current = courierOptions
      courierRef.current?.update(courierOptions)
    }, [courierOptions])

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

    const registerFloorElement = useCallback(
      (floorKey: string, element: HTMLDivElement | null) =>
        setMapEntry(floorElementsRef.current, floorKey, element),
      []
    )
    const registerContractingElement = useCallback(
      (floor: number, element: HTMLDivElement | null) =>
        setMapEntry(contractingElementsRef.current, floor, element),
      []
    )
    const registerFloorHandle = useCallback(
      (floor: number, handle: FloorSceneHandle | null) =>
        setMapEntry(floorHandlesRef.current, floor, handle),
      []
    )
    const registerSeatButton = useCallback(
      (seatKey: string, element: HTMLButtonElement | null) =>
        setMapEntry(seatButtonsRef.current, seatKey, element),
      []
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
        // scrollToFloor already positioned the viewport with pre-mounted neighbors; avoid browser focus re-scroll.
        button.focus({ preventScroll: true })
        if (!preventScroll) {
          const scrollEl = resolveTowerVerticalScrollRoot(scrollRef.current, scrollRootKind)
          if (scrollEl) {
            notifyProgrammaticScroll(scrollEl.scrollTop)
          }
        }
        return true
      },
      [notifyProgrammaticScroll, scrollRootKind, scrollToFloor]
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
        const next: SeatFocusTarget | null =
          key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown'
            ? nextSeatForArrowKey(liveFloors, current, key)
            : key === 'PageUp' || key === 'PageDown'
              ? nextSeatForPageKey(liveFloors, current, key)
              : null
        if (!next) {
          return
        }
        event.preventDefault()
        scrollToFloor(next.floor)
        seatButtonsRef.current.get(seatTargetKey(next))?.focus({ preventScroll: false })
        if (scrollRef.current) {
          notifyProgrammaticScroll(scrollRef.current.scrollTop)
        }
      },
      [notifyProgrammaticScroll, scrollToFloor]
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

    const topFloorKey = floors[0] ? floorStableKey(floors[0]) : null
    const bottomFloor = floors.at(-1)
    const bottomFloorKey = bottomFloor ? floorStableKey(bottomFloor) : null

    return (
      <div ref={scrollRef} className="tower-stage scrollbar-sleek min-h-0">
        <div ref={stageInnerRef} className="tower-stage-inner">
          <div
            ref={stackHostRef}
            className="relative mx-auto flex flex-col items-center"
            style={{ width: cssWidth }}
          >
            <TowerStrip
              kind="roof"
              scene={scene}
              options={sceneOptions}
              visible={topFloorKey !== null && visibleFloors.has(topFloorKey)}
              cssWidth={cssWidth}
              cssHeight={roofCssHeight}
            />
            {renderedFloors.map(({ floor, contracting }) => {
              const floorKey = floorStableKey(floor)
              const floorSelectedId = floorContainsMember(floor, selectedMemberId)
                ? selectedMemberId
                : null
              const floorHighlights = floorHasAnyHighlight(floor, highlightedMemberIds)
                ? highlightedMemberIds
                : EMPTY_HIGHLIGHTS
              return (
                <TowerFloorCanvas
                  key={floorKey}
                  floor={floor}
                  floorKey={floorKey}
                  commanderCounts={floor.kind === 'commander' ? commanderCounts : null}
                  scene={scene}
                  options={sceneOptions}
                  cssPxPerArtPx={cssScale}
                  cssWidth={cssWidth}
                  cssHeight={floorCssHeight}
                  contracting={contracting}
                  constructing={!contracting && constructingFloors.has(floor.floor)}
                  selectedMemberId={floorSelectedId}
                  highlightedMemberIds={floorHighlights}
                  mounted={contracting || mountedFloors.has(floorKey)}
                  visible={!contracting && visibleFloors.has(floorKey)}
                  registerFloorElement={registerFloorElement}
                  registerContractingElement={registerContractingElement}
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
              visible={bottomFloorKey !== null && visibleFloors.has(bottomFloorKey)}
              cssWidth={cssWidth}
              cssHeight={groundCssHeight}
            />
          </div>
        </div>
      </div>
    )
  }
)
