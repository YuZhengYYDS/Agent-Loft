import { useState } from 'react'
import { Crown, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { PixelPeople } from '@/lib/pixel-people/pixel-people-contract'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../../shared/bots/bot-avatar-color'
import type { TowerActions, TowerMemberView } from '../tower-view-contract'
import { TowerStatusGlyph } from './TowerBrandIcon'
import {
  computeIntegerPortraitMetrics,
  formatMemberLocation,
  runWithFinally,
  towerActionErrorMessage,
  towerStatusLabel
} from './tower-presentation'
import { useTowerDevicePixelRatio } from './use-tower-dpr'

const AVATAR_PX = 32

export type TowerVacantCommanderCardProps = {
  floor: number
  members: readonly TowerMemberView[]
  people: PixelPeople
  actions: Pick<TowerActions, 'setCommander'>
  pendingMemberIds?: ReadonlySet<string>
  onAssigned: (memberId: string) => void
}

export function TowerVacantCommanderCard({
  floor,
  members,
  people,
  actions,
  pendingMemberIds,
  onAssigned
}: TowerVacantCommanderCardProps): React.JSX.Element {
  const t = useTranslate()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const dpr = useTowerDevicePixelRatio()
  const { scale, cssSize } = computeIntegerPortraitMetrics(
    people.portraitSize('icon'),
    AVATAR_PX,
    dpr
  )

  const assign = async (memberId: string): Promise<void> => {
    if (busyId) {
      return
    }
    setBusyId(memberId)
    setError(null)
    await runWithFinally(
      async () => {
        try {
          const result = await actions.setCommander(memberId)
          if (result.ok) {
            onAssigned(result.memberId ?? memberId)
          } else {
            setError(towerActionErrorMessage(result.reason, result.message, t))
          }
        } catch {
          setError(towerActionErrorMessage('failed', null, t))
        }
      },
      () => setBusyId(null)
    )
  }

  return (
    <section
      data-tower-vacant-commander=""
      aria-label={t('tower.commander.assignTitle', 'Assign commander')}
      className="tower-section-card overflow-hidden rounded-xl"
    >
      <div className="tower-section-header flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold">
        <Crown aria-hidden="true" className="size-3.5 shrink-0" />
        <span>
          {t('tower.commander.vacantHeading', "{{floor}}F Commander's Office is open", { floor })}
        </span>
      </div>
      <div className="space-y-3 px-3.5 py-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          {t(
            'tower.commander.vacantHint',
            'Choose an existing team member to occupy the top-floor commander office.'
          )}
        </p>

        {error && (
          <p
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-xs text-destructive"
          >
            {error}
          </p>
        )}

        {members.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'tower.commander.noMembersToAssign',
              'Add a member to the office first, then assign them as commander.'
            )}
          </p>
        ) : (
          <div className="space-y-1.5">
            {members.map((member) => {
              const src = people.portraitUrl(member.person, 'icon', scale)
              const pending = busyId === member.memberId
              return (
                <div
                  key={member.memberId}
                  className="flex items-center gap-2 rounded-lg border border-border bg-background/70 px-2.5 py-2"
                >
                  <span
                    data-tower-portrait-frame=""
                    className="flex shrink-0 items-center justify-center overflow-hidden rounded-md"
                    style={{
                      width: AVATAR_PX,
                      height: AVATAR_PX,
                      backgroundColor: member.avatar.avatarColor ?? DEFAULT_BOT_AVATAR_COLOR
                    }}
                  >
                    <img
                      src={src}
                      alt=""
                      width={cssSize}
                      height={cssSize}
                      draggable={false}
                      className="tower-pixelated block shrink-0"
                      style={{ width: cssSize, height: cssSize }}
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-foreground">
                        {member.name}
                      </span>
                      <span className="font-mono text-3xs text-muted-foreground">
                        {member.employeeNo}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-2xs text-muted-foreground">
                      <TowerStatusGlyph status={member.status} compact />
                      <span>{towerStatusLabel(member.status, t)}</span>
                      <span>·</span>
                      <span className="truncate">{formatMemberLocation(member, t)}</span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={busyId !== null || Boolean(pendingMemberIds?.has(member.memberId))}
                    onClick={() => void assign(member.memberId)}
                  >
                    {pending ? <Loader2 className="size-3 animate-spin" /> : null}
                    <span>{t('tower.commander.assignButton', 'Assign')}</span>
                  </Button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </section>
  )
}
