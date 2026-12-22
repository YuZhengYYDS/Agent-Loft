import { useEffect, useRef, useState } from 'react'
import { ArrowRightLeft, Briefcase, Crown, MoreHorizontal, Palette, UserMinus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import type { PixelPeople } from '@/lib/pixel-people/pixel-people-contract'
import type { TowerSeatRef } from '../../../../../shared/tower/tower-state-contract'
import type { TowerActions, TowerFloorView, TowerMemberView } from '../tower-view-contract'
import { TowerBadgeSubDialogs, type BadgeSubDialogKind } from './TowerBadgeSubDialogs'
import {
  captureTowerFocusAnchor,
  scheduleTowerFocusRestore,
  type TowerFocusRestoreHandle
} from './tower-focus-restore'
import { collectEmptySeats } from './tower-navigation'
import { towerActionErrorMessage } from './tower-ui-helpers'

export type TowerBadgeActionMenuProps = {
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

export function TowerBadgeActionMenu({
  member,
  floors,
  people,
  actions,
  actionBusy = false,
  onOpenSubDialogChange,
  onRemoved
}: TowerBadgeActionMenuProps): React.JSX.Element {
  const t = useTranslate()
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const focusRestoreRef = useRef<TowerFocusRestoreHandle | null>(null)
  const [activeDialog, setActiveDialog] = useState<BadgeSubDialogKind>(null)
  const [moving, setMoving] = useState(false)
  const [moveError, setMoveError] = useState<string | null>(null)

  useEffect(() => () => focusRestoreRef.current?.cancel(), [])

  const restoreTriggerFocus = (): void => {
    const trigger = triggerRef.current
    const officeRoot = trigger?.closest<HTMLElement>('[data-office-view]') ?? null
    focusRestoreRef.current?.cancel()
    focusRestoreRef.current = scheduleTowerFocusRestore({
      anchor: captureTowerFocusAnchor(trigger),
      getOfficeRoot: () => officeRoot ?? document.querySelector<HTMLElement>('[data-office-view]')
    })
  }

  const busy = actionBusy || moving
  const emptySeats = collectEmptySeats(floors)
  const isSessionMember = member.source.kind === 'session'
  const canMoveSeat = !member.isCommander && emptySeats.length > 0

  const setDialog = (next: BadgeSubDialogKind): void => {
    setMoveError(null)
    setActiveDialog(next)
    onOpenSubDialogChange?.(next !== null)
    if (next === null) {
      restoreTriggerFocus()
    }
  }

  const handleMoveSeat = async (seat: TowerSeatRef): Promise<void> => {
    if (busy) {
      return
    }
    setMoving(true)
    setMoveError(null)
    try {
      const result = await actions.moveSeat(member.memberId, seat)
      if (!result.ok) {
        setMoveError(towerActionErrorMessage(result.reason, result.message, t))
      }
    } catch {
      setMoveError(towerActionErrorMessage('failed', null, t))
    } finally {
      setMoving(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={triggerRef}
            type="button"
            size="icon-xs"
            variant="ghost"
            disabled={busy}
            aria-label={t('tower.badgeMenu.triggerAria', 'Member actions')}
            data-tower-badge-menu-trigger=""
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={!isSessionMember || busy}
            onSelect={() => {
              if (isSessionMember && !busy) {
                setDialog('avatar')
              }
            }}
          >
            <Palette className="size-3.5" />
            <span>
              {isSessionMember
                ? t('tower.badgeMenu.changeAvatar', 'Change avatar')
                : t('tower.badgeMenu.changeAvatarBotPending', 'Change avatar (edit on bot)')}
            </span>
          </DropdownMenuItem>

          <DropdownMenuItem disabled={busy} onSelect={() => setDialog('role')}>
            <Briefcase className="size-3.5" />
            <span>{t('tower.badgeMenu.setRole', 'Set role')}</span>
          </DropdownMenuItem>

          <DropdownMenuItem disabled={busy} onSelect={() => setDialog('commander')}>
            <Crown className="size-3.5" />
            <span>
              {member.isCommander
                ? t('tower.badgeMenu.clearCommander', 'Clear commander')
                : t('tower.badgeMenu.setCommander', 'Set as commander')}
            </span>
          </DropdownMenuItem>

          {!member.isCommander && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger disabled={!canMoveSeat || busy}>
                <ArrowRightLeft className="size-3.5" />
                <span>{t('tower.badgeMenu.moveSeat', 'Move to empty desk')}</span>
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <div className="max-h-60 overflow-y-auto scrollbar-sleek">
                  {emptySeats.map((seat) => (
                    <DropdownMenuItem
                      key={`${seat.floor}-${seat.seat}`}
                      disabled={busy}
                      onSelect={() => void handleMoveSeat(seat)}
                    >
                      {t('tower.location.regularSeat', '{{floor}}F · Desk {{seat}}', {
                        floor: seat.floor,
                        seat: seat.seat + 1
                      })}
                    </DropdownMenuItem>
                  ))}
                </div>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}

          <DropdownMenuSeparator />

          <DropdownMenuItem
            variant="destructive"
            disabled={busy}
            onSelect={() => setDialog('remove')}
          >
            <UserMinus className="size-3.5" />
            <span>{t('tower.badgeMenu.remove', 'Remove from office')}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {moveError && (
        <span role="alert" className="sr-only">
          {moveError}
        </span>
      )}

      {activeDialog && (
        <TowerBadgeSubDialogs
          key={`${member.memberId}-${activeDialog}`}
          activeDialog={activeDialog}
          member={member}
          people={people}
          actions={actions}
          onClose={() => setDialog(null)}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            restoreTriggerFocus()
          }}
          onRemoved={onRemoved}
        />
      )}
    </>
  )
}
