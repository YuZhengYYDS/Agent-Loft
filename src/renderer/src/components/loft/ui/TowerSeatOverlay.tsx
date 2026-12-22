import { memo } from 'react'
import { Crown, Plus, Star } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { SeatAnchor } from '../scene/tower-scene-contract'
import { TOWER_FLOOR_HEIGHT, TOWER_FLOOR_WIDTH } from '../scene/tower-scene-contract'
import type { TowerMemberView } from '../tower-view-contract'
import { TowerStatusGlyph } from './TowerBrandIcon'
import { towerStatusLabel } from './tower-ui-helpers'

// Matches Helium TOWER_PLATE_ZONE ({ width: 44, height: 12 } on 384x160); swap to contract import once merged.
const FALLBACK_PLATE_ZONE = { width: 44, height: 12 } as const
const COMPACT_SCALE_THRESHOLD = 2.5

export type TowerSeatOverlayProps = {
  floor: number
  seatIndex: number | 'commander'
  anchor: SeatAnchor
  cssPxPerArtPx: number
  member: TowerMemberView | null
  selected: boolean
  arrivalHighlighted: boolean
  registerSeatButton: (seatKey: string, element: HTMLButtonElement | null) => void
  onSeatKeyDown: (seatKey: string, event: React.KeyboardEvent<HTMLButtonElement>) => void
  onSelectMember: (memberId: string) => void
  onSelectEmptySeat?: (floor: number, seatIndex: number | 'commander') => void
}

function pct(value: number, total: number): string {
  return `${(value / total) * 100}%`
}

export const TowerSeatOverlay = memo(function TowerSeatOverlay({
  floor,
  seatIndex,
  anchor,
  cssPxPerArtPx,
  member,
  selected,
  arrivalHighlighted,
  registerSeatButton,
  onSeatKeyDown,
  onSelectMember,
  onSelectEmptySeat
}: TowerSeatOverlayProps): React.JSX.Element {
  const t = useTranslate()
  const isCommander = seatIndex === 'commander'
  const statusText = member ? towerStatusLabel(member.status, t) : null

  const seatAttr = isCommander ? 'commander' : `${floor}-${seatIndex}`
  const ariaLabel = member
    ? isCommander
      ? t('tower.seat.commanderOccupiedAria', '{{name}}, {{status}}, {{floor}}F commander office', {
          name: member.name,
          status: statusText ?? '',
          floor
        })
      : t('tower.seat.regularOccupiedAria', '{{name}}, {{status}}, {{floor}}F desk {{seat}}', {
          name: member.name,
          status: statusText ?? '',
          floor,
          seat: seatIndex + 1
        })
    : isCommander
      ? t('tower.seat.commanderEmptyAria', '{{floor}}F commander office, unassigned', { floor })
      : t('tower.seat.regularEmptyAria', '{{floor}}F desk {{seat}}, empty', {
          floor,
          seat: seatIndex + 1
        })

  const plateLeft = pct(anchor.plate.x - anchor.hit.x, anchor.hit.width)
  const plateTop = pct(anchor.plate.y - anchor.hit.y, anchor.hit.height)
  const compactPlate = cssPxPerArtPx < COMPACT_SCALE_THRESHOLD
  const maxPlateWidth = Math.max(24, Math.floor(FALLBACK_PLATE_ZONE.width * cssPxPerArtPx))
  const maxPlateHeight = Math.max(10, Math.floor(FALLBACK_PLATE_ZONE.height * cssPxPerArtPx))

  const handleClick = (): void => {
    if (member) {
      onSelectMember(member.memberId)
    } else {
      onSelectEmptySeat?.(floor, seatIndex)
    }
  }

  // Front-row seats (3-4) layer above back-row seats (0-2) so front-row bubbles are never intercepted.
  const isFrontRow = typeof seatIndex === 'number' && seatIndex >= 3

  const button = (
    <button
      ref={(element) => registerSeatButton(seatAttr, element)}
      type="button"
      data-tower-seat={seatAttr}
      data-tower-seat-state={isCommander ? undefined : member ? 'occupied' : 'empty'}
      data-tower-member={member?.memberId}
      data-tower-status={member?.status}
      aria-label={ariaLabel}
      aria-pressed={member ? selected : undefined}
      title={member ? `${member.name} · ${statusText}` : undefined}
      onClick={handleClick}
      onKeyDown={(event) => onSeatKeyDown(seatAttr, event)}
      className={
        isFrontRow
          ? 'tower-seat-btn absolute z-20 m-0 cursor-pointer overflow-visible border-0 bg-transparent p-0'
          : 'tower-seat-btn absolute z-10 m-0 cursor-pointer overflow-visible border-0 bg-transparent p-0'
      }
      style={{
        left: pct(anchor.hit.x, TOWER_FLOOR_WIDTH),
        top: pct(anchor.hit.y, TOWER_FLOOR_HEIGHT),
        width: pct(anchor.hit.width, TOWER_FLOOR_WIDTH),
        height: pct(anchor.hit.height, TOWER_FLOOR_HEIGHT)
      }}
    >
      <span
        data-selected={selected ? 'true' : undefined}
        data-compact={compactPlate ? 'true' : undefined}
        data-tower-highlight={arrivalHighlighted ? 'arrival' : undefined}
        className="tower-plate pointer-events-auto absolute z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-md px-2 py-0.5 text-xs leading-tight font-semibold whitespace-nowrap select-none"
        style={{
          left: plateLeft,
          top: plateTop,
          maxWidth: maxPlateWidth,
          maxHeight: maxPlateHeight
        }}
      >
        {member ? (
          <>
            {isCommander ? (
              <Star
                aria-hidden="true"
                className={
                  compactPlate
                    ? 'tower-star-icon size-2.5 shrink-0'
                    : 'tower-star-icon size-3 shrink-0'
                }
              />
            ) : (
              <TowerStatusGlyph status={member.status} compact onSelectedSurface={selected} />
            )}
            <span className="min-w-0 truncate">{member.name}</span>
          </>
        ) : isCommander ? (
          <>
            <Crown
              aria-hidden="true"
              className={compactPlate ? 'size-2.5 shrink-0' : 'size-3 shrink-0'}
            />
            <span className="min-w-0 truncate">
              {t('tower.commander.assignTitle', 'Assign commander')}
            </span>
          </>
        ) : (
          <Plus
            aria-hidden="true"
            className={compactPlate ? 'mx-1 size-3 shrink-0' : 'mx-2 size-3.5 shrink-0'}
          />
        )}
      </span>
    </button>
  )

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {member ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="font-medium">{member.name}</span>
            <span>·</span>
            <span>{statusText}</span>
          </span>
        ) : isCommander ? (
          t('tower.seat.assignCommander', 'Unassigned commander office')
        ) : (
          t('tower.seat.emptyTooltip', 'Empty desk — add a member')
        )}
      </TooltipContent>
    </Tooltip>
  )
})
