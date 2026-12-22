import { memo, useEffect, useMemo, useRef } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type {
  FloorScene,
  FloorSceneHandle,
  SceneOptions,
  ScenePerson,
  TowerSceneModule
} from '../scene/tower-scene-contract'
import { TOWER_FLOOR_HEIGHT, TOWER_FLOOR_WIDTH } from '../scene/tower-scene-contract'
import type { TowerFloorView, TowerMemberView } from '../tower-view-contract'
import { TowerSeatOverlay } from './TowerSeatOverlay'
import { formatFloorTitle } from './tower-ui-helpers'

export type TowerFloorCanvasProps = {
  floor: TowerFloorView
  scene: TowerSceneModule
  options: SceneOptions
  cssWidth: number
  cssHeight: number
  /** Clipped outer slot height during floor expansion (defaults to cssHeight). */
  slotHeight: number
  instantTransition: boolean
  selectedMemberId: string | null
  highlightedMemberIds: ReadonlySet<string>
  mounted: boolean
  visible: boolean
  registerFloorElement: (floor: number, element: HTMLDivElement | null) => void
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

function toFloorScene(floor: TowerFloorView, selectedMemberId: string | null): FloorScene {
  if (floor.kind === 'commander') {
    const board = floor.board
    return {
      kind: 'commander',
      floor: floor.floor,
      commander: toScenePerson(floor.commander, selectedMemberId),
      board: board
        ? {
            working:
              (board.coordinating?.filter((task) => task.state === 'running').length ?? 0) +
              (board.subtasks?.filter((task) => task.state === 'running').length ?? 0),
            needsInput: board.subtasks?.filter((task) => task.state === 'needs-input').length ?? 0,
            failed: board.failed?.length ?? 0,
            completed: board.completed?.length ?? 0
          }
        : null
    }
  }
  return {
    kind: 'regular',
    floor: floor.floor,
    seats: floor.seats.map((member) => toScenePerson(member, selectedMemberId))
  }
}

function pct(value: number, total: number): string {
  return `${(value / total) * 100}%`
}

export const TowerFloorCanvas = memo(function TowerFloorCanvas({
  floor,
  scene,
  options,
  cssWidth,
  cssHeight,
  slotHeight,
  instantTransition,
  selectedMemberId,
  highlightedMemberIds,
  mounted,
  visible,
  registerFloorElement,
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

  const floorScene = useMemo(() => toFloorScene(floor, selectedMemberId), [floor, selectedMemberId])

  const initialSceneRef = useRef(floorScene)
  const initialOptionsRef = useRef(options)
  initialSceneRef.current = floorScene
  initialOptionsRef.current = options

  useEffect(() => {
    if (!mounted) {
      return
    }
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    const handle = scene.mountFloor(canvas, initialSceneRef.current, initialOptionsRef.current)
    handleRef.current = handle
    registerFloorHandle(floor.floor, handle)
    return () => {
      registerFloorHandle(floor.floor, null)
      handle.destroy()
      handleRef.current = null
    }
  }, [floor.floor, mounted, registerFloorHandle, scene])

  useEffect(() => {
    handleRef.current?.update(floorScene, options)
  }, [floorScene, options])

  useEffect(() => {
    handleRef.current?.setVisible(visible)
  }, [visible])

  const { anchors } = scene
  const floorTitle = formatFloorTitle(floor.floor, floor.kind, t)

  return (
    <div
      ref={(element) => registerFloorElement(floor.floor, element)}
      data-tower-floor={String(floor.floor)}
      data-tower-floor-kind={floor.kind}
      data-instant={instantTransition ? 'true' : undefined}
      className="tower-floor-slot relative shrink-0 select-none"
      style={{ width: cssWidth, height: slotHeight }}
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

        {floor.kind === 'commander' && floor.board !== null && (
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

        {floor.kind === 'commander' ? (
          <TowerSeatOverlay
            floor={floor.floor}
            seatIndex="commander"
            anchor={anchors.commanderSeat}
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
                member={member}
                selected={member !== null && member.memberId === selectedMemberId}
                arrivalHighlighted={member !== null && highlightedMemberIds.has(member.memberId)}
                registerSeatButton={registerSeatButton}
                onSeatKeyDown={onSeatKeyDown}
                onSelectMember={onSelectMember}
                onSelectEmptySeat={onSelectEmptySeat}
              />
            )
          })
        )}
      </div>
    </div>
  )
})
