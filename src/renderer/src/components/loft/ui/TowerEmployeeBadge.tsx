import { memo, useMemo } from 'react'
import { Star } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { PixelPeople } from '@/lib/pixel-people/pixel-people-contract'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../../shared/bots/bot-avatar-color'
import type { TowerActions, TowerFloorView, TowerMemberView } from '../tower-view-contract'
import { TowerBadgeActionMenu } from './TowerBadgeActionMenu'
import { TowerStatusGlyph } from './TowerBrandIcon'
import {
  BARCODE_VIEWBOX_WIDTH,
  computeIntegerPortraitMetrics,
  formatMemberLocation,
  formatMemberRole,
  generateBarcodeBars,
  towerStatusLabel
} from './tower-presentation'
import { useTowerDevicePixelRatio } from './use-tower-dpr'

const PORTRAIT_FRAME_PX = 160

export type TowerEmployeeBadgeProps = {
  member: TowerMemberView
  floors: readonly TowerFloorView[]
  people: PixelPeople
  actions: Pick<
    TowerActions,
    'setRole' | 'setProfile' | 'setCommander' | 'moveSeat' | 'removeFromOffice'
  >
  actionBusy?: boolean
  onOpenSubDialogChange?: (open: boolean) => void
  onRemoved?: (memberId: string) => void
}

function BadgeClip(): React.JSX.Element {
  return (
    <div className="relative z-10 flex flex-col items-center" aria-hidden="true">
      <div className="tower-lanyard" />
      <svg viewBox="0 0 56 36" width={56} height={36} className="-mt-2 -mb-5 drop-shadow-xs">
        <rect
          x="8"
          y="2"
          width="40"
          height="14"
          rx="4"
          fill="var(--tower-clip-mid)"
          stroke="var(--tower-clip-dark)"
          strokeWidth="1.5"
        />
        <rect x="13" y="6" width="30" height="6" rx="2" fill="var(--tower-panel-bg)" />
        <rect
          x="21"
          y="10"
          width="14"
          height="23"
          rx="3"
          fill="var(--tower-clip-light)"
          stroke="var(--tower-clip-dark)"
          strokeWidth="1.5"
        />
        <rect x="24" y="13" width="8" height="16" rx="1.5" fill="var(--tower-clip-mid)" />
        <rect x="25.5" y="14.5" width="2" height="13" rx="0.75" fill="var(--tower-clip-light)" />
      </svg>
    </div>
  )
}

export const TowerEmployeeBadge = memo(function TowerEmployeeBadge({
  member,
  floors,
  people,
  actions,
  actionBusy = false,
  onOpenSubDialogChange,
  onRemoved
}: TowerEmployeeBadgeProps): React.JSX.Element {
  const t = useTranslate()
  const dpr = useTowerDevicePixelRatio()
  const artSide = people.portraitSize('bust')
  const { scale, cssSize } = computeIntegerPortraitMetrics(artSide, PORTRAIT_FRAME_PX, dpr)
  const portraitSrc = people.portraitUrl(member.person, 'bust', scale)

  const roleText = formatMemberRole(member, t)
  const locationText = formatMemberLocation(member, t)
  const statusText = towerStatusLabel(member.status, t)
  const barcodeBars = useMemo(() => generateBarcodeBars(member.employeeNo), [member.employeeNo])
  const waitingOnText =
    member.status === 'waiting' && member.waitingOn !== null ? member.waitingOn : null

  return (
    <section
      data-tower-badge=""
      data-tower-member={member.memberId}
      aria-label={t('tower.badge.ariaLabel', 'Employee badge for {{name}}', {
        name: member.name
      })}
      className="flex flex-col items-center"
    >
      <BadgeClip />
      <div className="tower-badge-card relative w-full max-w-[332px] overflow-hidden rounded-2xl">
        {/* Purple brand header */}
        <div className="tower-badge-header relative flex flex-col items-center px-4 pt-3.5 pb-2.5">
          <div aria-hidden="true" className="mb-2 h-1.5 w-11 rounded-full bg-background/20" />
          <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.14em] uppercase">
            <Star aria-hidden="true" className="tower-star-icon size-3.5" />
            <span>AGENT LOFT</span>
          </div>
        </div>

        {/* Paper-white card face */}
        <div className="tower-badge-face relative flex flex-col items-center px-5 pt-3.5 pb-3.5">
          <div className="absolute top-2.5 right-2.5 z-10">
            <TowerBadgeActionMenu
              member={member}
              floors={floors}
              people={people}
              actions={actions}
              actionBusy={actionBusy}
              onOpenSubDialogChange={onOpenSubDialogChange}
              onRemoved={onRemoved}
            />
          </div>

          <div
            data-tower-portrait-frame=""
            className="flex items-center justify-center overflow-hidden rounded-xl"
            style={{
              width: PORTRAIT_FRAME_PX,
              height: PORTRAIT_FRAME_PX,
              backgroundColor: member.avatar.avatarColor ?? DEFAULT_BOT_AVATAR_COLOR
            }}
          >
            <img
              src={portraitSrc}
              alt={member.name}
              width={cssSize}
              height={cssSize}
              draggable={false}
              className="tower-pixelated block shrink-0"
              style={{ width: cssSize, height: cssSize }}
            />
          </div>

          <div className="tower-badge-identity mt-2.5 flex max-w-full flex-col items-center text-center">
            <div className="flex max-w-full items-center gap-1.5">
              <h2 className="truncate text-[21px] leading-tight font-bold tracking-tight">
                {member.name}
              </h2>
              {member.isCommander && (
                <span
                  title={t('tower.role.commander', 'Chief Orchestrator')}
                  className="inline-flex shrink-0 items-center"
                >
                  <Star aria-hidden="true" className="tower-star-icon size-4" />
                </span>
              )}
            </div>
            {roleText && (
              <p className="tower-badge-muted mt-0.5 max-w-full truncate text-xs font-medium">
                {roleText}
              </p>
            )}
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium">
              <TowerStatusGlyph status={member.status} compact />
              <span>{statusText}</span>
              {member.paused && (
                <span className="tower-badge-muted rounded-full border border-border px-1.5 py-0.25 text-3xs">
                  {t('tower.badge.paused', 'Paused')}
                </span>
              )}
            </div>
            {waitingOnText && (
              <p
                data-tower-waiting-on=""
                className="tower-badge-muted mt-1 max-w-full break-words text-2xs leading-snug"
              >
                {waitingOnText}
              </p>
            )}
          </div>

          <dl className="tower-badge-divider mt-3 w-full space-y-1.5 border-t px-1.5 pt-2.5 text-xs">
            <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-2">
              <dt className="tower-badge-muted font-medium">{t('tower.badge.employeeNo', 'ID')}</dt>
              <dd className="truncate font-mono font-medium tabular-nums">{member.employeeNo}</dd>
            </div>
            {member.model && (
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-2">
                <dt className="tower-badge-muted font-medium">{t('tower.badge.model', 'Model')}</dt>
                <dd className="truncate font-medium">{member.model}</dd>
              </div>
            )}
            <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-2">
              <dt className="tower-badge-muted font-medium">
                {t('tower.badge.location', 'Location')}
              </dt>
              <dd className="truncate font-medium">{locationText}</dd>
            </div>
            {member.hostLabel && (
              <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-baseline gap-2">
                <dt className="tower-badge-muted font-medium">{t('tower.badge.host', 'Host')}</dt>
                <dd className="truncate font-medium">{member.hostLabel}</dd>
              </div>
            )}
          </dl>

          <svg
            aria-hidden="true"
            viewBox={`0 0 ${BARCODE_VIEWBOX_WIDTH} 28`}
            className="mt-3 h-6 w-full max-w-[240px]"
            preserveAspectRatio="none"
          >
            {barcodeBars.map((bar, idx) => (
              <rect
                key={idx}
                x={bar.x}
                y={0}
                width={bar.width}
                height={28}
                fill="var(--tower-barcode-fg)"
              />
            ))}
          </svg>
        </div>
      </div>
    </section>
  )
})
