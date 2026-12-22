import { useEffect, useRef, useState } from 'react'
import { ArrowRightLeft, Briefcase, Crown, MoreHorizontal, Palette, UserMinus } from 'lucide-react'
import { toast } from 'sonner'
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
import { runWithFinally, towerActionErrorMessage } from './tower-presentation'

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
  const moveErrorToastRef = useRef<{ id: string | number; memberId: string } | null>(null)
  const [activeDialog, setActiveDialog] = useState<BadgeSubDialogKind>(null)
  const [moving, setMoving] = useState(false)

  useEffect(() => () => focusRestoreRef.current?.cancel(), [])

  useEffect(() => {
    const active = moveErrorToastRef.current
    if (active !== null && active.memberId !== member.memberId) {
      moveErrorToastRef.current = null
      toast.dismiss(active.id)
    }
  }, [member.memberId])

  const dismissMoveErrorToast = (): void => {
    const active = moveErrorToastRef.current
    if (active !== null) {
      moveErrorToastRef.current = null
      toast.dismiss(active.id)
    }
  }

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
  const canMoveSeat = !member.isCommander && emptySeats.length > 0

  const setDialog = (next: BadgeSubDialogKind): void => {
    dismissMoveErrorToast()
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
    const targetMemberId = member.memberId
    setMoving(true)
    dismissMoveErrorToast()
    await runWithFinally(
      async () => {
        try {
          const result = await actions.moveSeat(targetMemberId, seat)
          if (!result.ok) {
            const id = toast.error(towerActionErrorMessage(result.reason, result.message, t))
            moveErrorToastRef.current = { id, memberId: targetMemberId }
          }
        } catch {
          const id = toast.error(towerActionErrorMessage('failed', null, t))
          moveErrorToastRef.current = { id, memberId: targetMemberId }
        }
      },
      () => setMoving(false)
    )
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
            disabled={busy}
            onSelect={() => {
              if (!busy) {
                setDialog('avatar')
              }
            }}
          >
            <Palette className="size-3.5" />
            <span>{t('tower.badgeMenu.changeAvatar', 'Change avatar')}</span>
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
