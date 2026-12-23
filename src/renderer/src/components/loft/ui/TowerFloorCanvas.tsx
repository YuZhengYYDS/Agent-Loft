import { memo, useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  type FloorScene,
  type FloorSceneHandle,
  type SceneOptions,
  type ScenePerson,
  type TowerSceneModule
} from '../scene/tower-scene-contract'
import type { TowerFloorView, TowerMemberView } from '../tower-view-contract'
import { TowerSeatOverlay } from './TowerSeatOverlay'
import { formatFloorTitle } from './tower-presentation'

export type CommanderBoardCounts = {
  working: number
  needsInput: number
  failed: number
}

export type TowerFloorCanvasProps = {
  floor: TowerFloorView
  /** Stable key ('commander' | 'regular-N') so commander keeps one DOM/canvas instance across floor count changes. */
  floorKey: string
  /** Team counts passed ONLY to the commander floor; regular floors always receive null so count changes never redraw them. */
  commanderCounts: CommanderBoardCounts | null
  scene: TowerSceneModule
  options: SceneOptions
  cssPxPerArtPx: number
  cssWidth: number
  cssHeight: number
  /** True while a removed regular floor is visually collapsing out; omits live selectors and refs. */
  contracting?: boolean
  /** True while a newly expanded regular floor is playing playConstruction(); hides seat plates & `+` pills. */
  constructing?: boolean
  selectedMemberId: string | null
  highlightedMemberIds: ReadonlySet<string>
  mounted: boolean
  visible: boolean
  registerFloorElement: (floorKey: string, element: HTMLDivElement | null) => void
  registerContractingElement: (floor: number, element: HTMLDivElement | null) => void
  registerFloorHandle: (floor: number, handle: FloorSceneHandle | null) => void
  registerSeatButton: (seatKey: string, element: HTMLButtonElement | null) => void
  onSeatKeyDown: (seatKey: string, event: React.KeyboardEvent<HTMLButtonElement>) => void
  onSelectMember: (memberId: string) => void
  onSelectEmptySeat: (floor: number, seatIndex: number | 'commander') => void
  onSelectCommanderBoard: () => void
}

function toScenePerson(
  member: TowerMemberView | null,
  selectedId: string | null
): ScenePerson | null {
  if (!member) {
    return null
  }
  return {
    memberId: member.memberId,
    person: member.person,
    status: member.status,
    selected: member.memberId === selectedId
  }
}

function toFloorScene(
  floor: TowerFloorView,
  selectedMemberId: string | null,
  commanderCounts: CommanderBoardCounts | null
): FloorScene {
  if (floor.kind === 'commander') {
    return {
      kind: 'commander',
      floor: floor.floor,
      commander: toScenePerson(floor.commander, selectedMemberId),
      board: {
        working: commanderCounts?.working ?? 0,
        needsInput: commanderCounts?.needsInput ?? 0,
        failed: commanderCounts?.failed ?? 0,
        completed: floor.board?.completed?.length ?? 0
      }
    }
  }
  return {
    kind: 'regular',
    floor: floor.floor,
    seats: floor.seats.map((member) => toScenePerson(member, selectedMemberId))
  }
}

function scenePersonEqual(a: ScenePerson | null, b: ScenePerson | null): boolean {
  if (a === b) {
    return true
  }
  if (!a || !b) {
    return false
  }
  return (
    a.memberId === b.memberId &&
    a.status === b.status &&
    a.selected === b.selected &&
    a.person.mascotId === b.person.mascotId &&
    a.person.outfit === b.person.outfit
  )
}

function floorSceneEqual(a: FloorScene, b: FloorScene): boolean {
  if (a === b) {
    return true
  }
  if (a.kind !== b.kind || a.floor !== b.floor) {
    return false
  }
  if (a.kind === 'commander' && b.kind === 'commander') {
    return (
      scenePersonEqual(a.commander, b.commander) &&
      a.board?.working === b.board?.working &&
      a.board?.needsInput === b.board?.needsInput &&
      a.board?.failed === b.board?.failed &&
      a.board?.completed === b.board?.completed
    )
  }
  if (a.kind === 'regular' && b.kind === 'regular') {
    if (a.seats.length !== b.seats.length) {
      return false
    }
    for (let i = 0; i < a.seats.length; i += 1) {
      if (!scenePersonEqual(a.seats[i] ?? null, b.seats[i] ?? null)) {
        return false
      }
    }
    return true
  }
  return false
}

function sceneOptionsEqual(a: SceneOptions, b: SceneOptions): boolean {
  return (
    a.theme === b.theme &&
    a.pixelScale === b.pixelScale &&
    a.devicePixelRatio === b.devicePixelRatio &&
    a.animate === b.animate
  )
}

function pct(value: number, total: number): string {
  return `${(value / total) * 100}%`
}

export const TowerFloorCanvas = memo(function TowerFloorCanvas({
  floor,
  floorKey,
  commanderCounts,
  scene,
  options,
  cssPxPerArtPx,
  cssWidth,
  cssHeight,
  contracting = false,
  constructing = false,
  selectedMemberId,
  highlightedMemberIds,
  mounted,
  visible,
  registerFloorElement,
  registerContractingElement,
  registerFloorHandle,
  registerSeatButton,
  onSeatKeyDown,
  onSelectMember,
  onSelectEmptySeat,
  onSelectCommanderBoard
}: TowerFloorCanvasProps): React.JSX.Element {
  const t = useTranslate()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const handleRef = useRef<FloorSceneHandle | null>(null)
  const lastSentRef = useRef<{ scene: FloorScene; options: SceneOptions } | null>(null)
  const lastVisibleRef = useRef<boolean | null>(null)

  const floorScene = useMemo(
    () => toFloorScene(floor, selectedMemberId, commanderCounts),
    [commanderCounts, floor, selectedMemberId]
  )

  const initialSceneRef = useRef(floorScene)
  const initialOptionsRef = useRef(options)
  const visibleRef = useRef(visible)

  useLayoutEffect(() => {
    initialSceneRef.current = floorScene
    initialOptionsRef.current = options
    visibleRef.current = visible
  }, [floorScene, options, visible])

  // Mount and draw synchronously before first paint; floor.floor and contracting stay out of deps so
  // commander (2F<->3F) and contracting regular floors never unmount or flash blank.
  useLayoutEffect(() => {
    if (!mounted) {
      return
    }
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    const mountedScene = initialSceneRef.current
    const mountedOptions = initialOptionsRef.current
    const initialVisible = visibleRef.current
    const handle = scene.mountFloor(canvas, mountedScene, mountedOptions)
    // Apply exact current visibility immediately so buffered off-screen floors never tick the animation clock.
    handle.setVisible(initialVisible)
    handleRef.current = handle
    lastSentRef.current = { scene: mountedScene, options: mountedOptions }
    lastVisibleRef.current = initialVisible
    return () => {
      handle.destroy()
      handleRef.current = null
      lastSentRef.current = null
      lastVisibleRef.current = null
    }
  }, [floor.kind, mounted, scene])

  useLayoutEffect(() => {
    const handle = handleRef.current
    if (!handle || contracting) {
      return
    }
    registerFloorHandle(floor.floor, handle)
    return () => {
      registerFloorHandle(floor.floor, null)
    }
  }, [contracting, floor.floor, mounted, registerFloorHandle, scene])

  useLayoutEffect(() => {
    const handle = handleRef.current
    if (!handle) {
      return
    }
    const prev = lastSentRef.current
    if (
      prev &&
      floorSceneEqual(prev.scene, floorScene) &&
      sceneOptionsEqual(prev.options, options)
    ) {
      return
    }
    lastSentRef.current = { scene: floorScene, options }
    handle.update(floorScene, options)
  }, [floorScene, options])

  useLayoutEffect(() => {
    const handle = handleRef.current
    if (!handle || lastVisibleRef.current === visible) {
      return
    }
    lastVisibleRef.current = visible
    handle.setVisible(visible)
  }, [visible])

  const slotRefCallback = useCallback(
    (element: HTMLDivElement | null) => {
      if (contracting) {
        registerContractingElement(floor.floor, element)
      } else {
        registerFloorElement(floorKey, element)
      }
    },
    [contracting, floor.floor, floorKey, registerContractingElement, registerFloorElement]
  )

  const { anchors } = scene
  const floorTitle = formatFloorTitle(floor.floor, floor.kind, t)

  return (
    <div
      ref={slotRefCallback}
      data-tower-floor={contracting ? undefined : String(floor.floor)}
      data-tower-floor-kind={contracting ? undefined : floor.kind}
      data-tower-contracting-floor={contracting ? String(floor.floor) : undefined}
      aria-hidden={contracting ? true : undefined}
      className={
        contracting
          ? 'tower-floor-slot pointer-events-none relative shrink-0 select-none'
          : 'tower-floor-slot relative shrink-0 select-none'
      }
      style={{ width: cssWidth, height: cssHeight }}
    >
      {/* Inner floor keeps full scaled height so clipped expansion never stretches pixels. */}
      <div className="relative" style={{ width: cssWidth, height: cssHeight }}>
        {mounted ? (
          <canvas
            ref={canvasRef}
            className="tower-pixelated block size-full"
            style={{ width: cssWidth, height: cssHeight }}
          />
        ) : (
          <div aria-hidden="true" className="size-full bg-muted/40" />
        )}

        <div
          className="tower-floor-chip pointer-events-none absolute z-10 inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-xs font-semibold tracking-tight whitespace-nowrap"
          style={{
            left: pct(anchors.floorLabel.x, TOWER_FLOOR_WIDTH),
            top: pct(anchors.floorLabel.y, TOWER_FLOOR_HEIGHT)
          }}
        >
          {floorTitle}
        </div>

        {!contracting && floor.kind === 'commander' && floor.board !== null && (
          <button
            type="button"
            data-tower-commander-whiteboard=""
            aria-label={t('tower.board.openAria', 'View commander task board')}
            onClick={onSelectCommanderBoard}
            className="absolute z-10 cursor-pointer rounded-sm border-0 bg-transparent p-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            style={{
              left: pct(anchors.commanderBoard.x, TOWER_FLOOR_WIDTH),
              top: pct(anchors.commanderBoard.y, TOWER_FLOOR_HEIGHT),
              width: pct(anchors.commanderBoard.width, TOWER_FLOOR_WIDTH),
              height: pct(anchors.commanderBoard.height, TOWER_FLOOR_HEIGHT)
            }}
          />
        )}

        {!contracting &&
          (floor.kind === 'commander' ? (
            <TowerSeatOverlay
              floor={floor.floor}
              seatIndex="commander"
              anchor={anchors.commanderSeat}
              cssPxPerArtPx={cssPxPerArtPx}
              member={floor.commander}
              selected={floor.commander !== null && floor.commander.memberId === selectedMemberId}
              arrivalHighlighted={
                floor.commander !== null && highlightedMemberIds.has(floor.commander.memberId)
              }
              registerSeatButton={registerSeatButton}
              onSeatKeyDown={onSeatKeyDown}
              onSelectMember={onSelectMember}
              onSelectEmptySeat={onSelectEmptySeat}
            />
          ) : (
            anchors.regularSeats.map((anchor, seatIndex) => {
              const member = floor.seats[seatIndex] ?? null
              return (
                <TowerSeatOverlay
                  key={seatIndex}
                  floor={floor.floor}
                  seatIndex={seatIndex}
                  anchor={anchor}
                  cssPxPerArtPx={cssPxPerArtPx}
                  member={member}
                  selected={member !== null && member.memberId === selectedMemberId}
                  arrivalHighlighted={member !== null && highlightedMemberIds.has(member.memberId)}
                  hidePlate={constructing}
                  registerSeatButton={registerSeatButton}
                  onSeatKeyDown={onSeatKeyDown}
                  onSelectMember={onSelectMember}
                  onSelectEmptySeat={onSelectEmptySeat}
                />
              )
            })
          ))}
      </div>
    </div>
  )
})
