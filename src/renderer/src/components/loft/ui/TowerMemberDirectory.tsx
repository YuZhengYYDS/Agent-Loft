import { memo } from 'react'
import { Star } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { PixelPeople } from '@/lib/pixel-people/pixel-people-contract'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../../shared/bots/bot-avatar-color'
import type { TowerFloorView, TowerMemberView } from '../tower-view-contract'
import { TowerStatusGlyph } from './TowerBrandIcon'
import {
  computeIntegerPortraitMetrics,
  formatFloorTitle,
  formatMemberRole,
  towerStatusLabel
} from './tower-presentation'
import { useTowerDevicePixelRatio } from './use-tower-dpr'

const ICON_FRAME_PX = 36

export type TowerMemberDirectoryProps = {
  floors: readonly TowerFloorView[]
  people: PixelPeople
  hideVacantCommander?: boolean
  onSelectMember: (memberId: string) => void
}

function membersOnFloor(floor: TowerFloorView): readonly TowerMemberView[] {
  if (floor.kind === 'commander') {
    return floor.commander ? [floor.commander] : []
  }
  return floor.seats.filter((member): member is TowerMemberView => member !== null)
}

export const TowerMemberDirectory = memo(function TowerMemberDirectory({
  floors,
  people,
  hideVacantCommander = false,
  onSelectMember
}: TowerMemberDirectoryProps): React.JSX.Element {
  const t = useTranslate()
  const dpr = useTowerDevicePixelRatio()
  const artSide = people.portraitSize('icon')
  const { scale, cssSize } = computeIntegerPortraitMetrics(artSide, ICON_FRAME_PX, dpr)

  const groups = floors
    .filter((floor) => !(hideVacantCommander && floor.kind === 'commander' && !floor.commander))
    .map((floor) => ({
      floor,
      members: membersOnFloor(floor)
    }))
  const totalMembers = groups.reduce((sum, group) => sum + group.members.length, 0)

  return (
    <div className="mx-auto flex w-full max-w-[332px] flex-col gap-3 py-4">
      <div className="px-1">
        <h2 className="text-sm font-semibold text-foreground">
          {t('tower.directory.title', 'Team directory')}
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {t('tower.directory.hint', 'Select a desk or member to inspect their badge.')}
        </p>
      </div>

      {totalMembers === 0 ? (
        <div className="tower-section-card rounded-xl px-4 py-6 text-center text-xs text-muted-foreground">
          {t('tower.directory.empty', 'No members seated yet.')}
        </div>
      ) : (
        groups.map(({ floor, members }) => (
          <section
            key={`${floor.kind}-${floor.floor}`}
            className="tower-section-card overflow-hidden rounded-xl"
          >
            <div className="tower-section-header flex items-center justify-between px-3.5 py-2 text-xs font-semibold">
              <span>{formatFloorTitle(floor.floor, floor.kind, t)}</span>
              <span className="tabular-nums">{members.length}</span>
            </div>
            {members.length === 0 ? (
              <p className="px-3.5 py-3 text-xs text-muted-foreground">
                {floor.kind === 'commander'
                  ? t('tower.directory.noCommander', 'No commander assigned')
                  : t('tower.directory.emptyFloor', 'All desks open')}
              </p>
            ) : (
              <div className="divide-y divide-border p-1">
                {members.map((member) => {
                  const portraitSrc = people.portraitUrl(member.person, 'icon', scale)
                  const roleText = formatMemberRole(member, t)
                  const statusText = towerStatusLabel(member.status, t)
                  return (
                    <button
                      key={member.memberId}
                      type="button"
                      data-tower-member={member.memberId}
                      data-tower-status={member.status}
                      onClick={() => onSelectMember(member.memberId)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <span
                        data-tower-portrait-frame=""
                        className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg"
                        style={{
                          width: ICON_FRAME_PX,
                          height: ICON_FRAME_PX,
                          backgroundColor: member.avatar.avatarColor ?? DEFAULT_BOT_AVATAR_COLOR
                        }}
                      >
                        <img
                          src={portraitSrc}
                          alt=""
                          width={cssSize}
                          height={cssSize}
                          draggable={false}
                          className="tower-pixelated block shrink-0"
                          style={{ width: cssSize, height: cssSize }}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1">
                          <span className="truncate text-xs font-semibold text-foreground">
                            {member.name}
                          </span>
                          {member.isCommander && (
                            <Star aria-hidden="true" className="tower-star-icon size-3 shrink-0" />
                          )}
                          <span className="ml-auto shrink-0 font-mono text-3xs text-muted-foreground">
                            {member.employeeNo}
                          </span>
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-2xs text-muted-foreground">
                          <TowerStatusGlyph status={member.status} compact />
                          <span className="shrink-0">{statusText}</span>
                          {roleText && <span className="truncate">· {roleText}</span>}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        ))
      )}
    </div>
  )
})
