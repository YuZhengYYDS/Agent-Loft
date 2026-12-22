import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type { PixelPeople } from '@/lib/pixel-people/pixel-people-contract'
import type { BotMascotId } from '../../../../../shared/bot-avatar'
import type { TowerActionResult, TowerActions, TowerMemberView } from '../tower-view-contract'
import { computeIntegerPortraitMetrics, towerActionErrorMessage } from './tower-ui-helpers'
import { useTowerDevicePixelRatio } from './use-tower-dpr'

export type BadgeSubDialogKind = 'role' | 'avatar' | 'commander' | 'remove' | null

const PICKER_AVATAR_PX = 40

export type TowerBadgeSubDialogsProps = {
  activeDialog: BadgeSubDialogKind
  member: TowerMemberView
  people: PixelPeople
  actions: Pick<TowerActions, 'setRole' | 'setProfile' | 'setCommander' | 'removeFromOffice'>
  onClose: () => void
  onCloseAutoFocus?: (event: Event) => void
  onRemoved?: (memberId: string) => void
}

export function TowerBadgeSubDialogs({
  activeDialog,
  member,
  people,
  actions,
  onClose,
  onCloseAutoFocus,
  onRemoved
}: TowerBadgeSubDialogsProps): React.JSX.Element {
  const t = useTranslate()
  const initialRole = (member.role ?? '').trim()
  const [roleDraft, setRoleDraft] = useState(member.role ?? '')
  const [selectedMascot, setSelectedMascot] = useState<BotMascotId>(member.person.mascotId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const closeCleanly = (): void => {
    if (busy) {
      return
    }
    setError(null)
    onClose()
  }

  const runAction = async (
    task: () => Promise<TowerActionResult>,
    onSuccess?: () => void
  ): Promise<void> => {
    if (busy) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await task()
      if (result.ok) {
        onSuccess?.()
        onClose()
      } else {
        setError(towerActionErrorMessage(result.reason, result.message, t))
      }
    } catch {
      setError(towerActionErrorMessage('failed', null, t))
    } finally {
      setBusy(false)
    }
  }

  const dpr = useTowerDevicePixelRatio()
  const { scale, cssSize } = computeIntegerPortraitMetrics(
    people.portraitSize('portrait'),
    PICKER_AVATAR_PX,
    dpr
  )

  return (
    <>
      <Dialog open={activeDialog === 'role'} onOpenChange={(open) => !open && closeCleanly()}>
        <DialogContent size="confirm" busy={busy} onCloseAutoFocus={onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>{t('tower.badgeMenu.setRoleTitle', 'Set member role')}</DialogTitle>
            <DialogDescription>
              {t('tower.badgeMenu.setRoleHint', 'Shown under {{name}} on the employee badge.', {
                name: member.name
              })}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              const trimmed = roleDraft.trim()
              if (trimmed === initialRole) {
                closeCleanly()
                return
              }
              void runAction(() => actions.setRole(member.memberId, trimmed || null))
            }}
          >
            <Input
              value={roleDraft}
              onChange={(event) => setRoleDraft(event.target.value)}
              placeholder={t('tower.badgeMenu.rolePlaceholder', 'e.g. Frontend Engineer')}
              aria-label={t('tower.badgeMenu.setRole', 'Set role')}
              disabled={busy}
              autoFocus
            />
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={busy} onClick={closeCleanly}>
                {t('tower.actions.cancel', 'Cancel')}
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
                <span>{t('tower.actions.save', 'Save')}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={activeDialog === 'avatar'} onOpenChange={(open) => !open && closeCleanly()}>
        <DialogContent size="list" busy={busy} onCloseAutoFocus={onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>
              {t('tower.badgeMenu.changeAvatarTitle', 'Choose pixel avatar')}
            </DialogTitle>
            <DialogDescription>
              {t('tower.badgeMenu.changeAvatarHint', 'Updates {{name}} in the office and badge.', {
                name: member.name
              })}
            </DialogDescription>
          </DialogHeader>
          <div className="grid max-h-64 grid-cols-5 gap-2 overflow-y-auto p-1 scrollbar-sleek">
            {people.mascotIds.map((mascotId) => {
              const src = people.portraitUrl({ mascotId, outfit: null }, 'portrait', scale)
              const active = selectedMascot === mascotId
              return (
                <button
                  key={mascotId}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedMascot(mascotId)}
                  className={
                    active
                      ? 'flex flex-col items-center justify-center rounded-lg border-2 border-ring bg-accent p-1.5 focus-visible:outline-none'
                      : 'flex flex-col items-center justify-center rounded-lg border border-border p-1.5 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                  }
                >
                  <img
                    src={src}
                    alt={mascotId}
                    width={cssSize}
                    height={cssSize}
                    draggable={false}
                    className="tower-pixelated block"
                    style={{ width: cssSize, height: cssSize }}
                  />
                </button>
              )
            })}
          </div>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={closeCleanly}>
              {t('tower.actions.cancel', 'Cancel')}
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(() =>
                  actions.setProfile(member.memberId, { avatar: `mascot:${selectedMascot}` })
                )
              }
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              <span>{t('tower.actions.save', 'Save')}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={activeDialog === 'commander'} onOpenChange={(open) => !open && closeCleanly()}>
        <DialogContent size="confirm" busy={busy} onCloseAutoFocus={onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>
              {member.isCommander
                ? t('tower.badgeMenu.clearCommanderTitle', 'Clear commander role?')
                : t('tower.badgeMenu.setCommanderTitle', 'Set {{name}} as commander?', {
                    name: member.name
                  })}
            </DialogTitle>
            <DialogDescription>
              {member.isCommander
                ? t(
                    'tower.badgeMenu.clearCommanderDesc',
                    'The top-floor commander office will stay open until you assign another member.'
                  )
                : t(
                    'tower.badgeMenu.setCommanderDesc',
                    '{{name}} will move to the top-floor commander office. Their employee ID stays the same.',
                    { name: member.name }
                  )}
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={busy} onClick={closeCleanly}>
              {t('tower.actions.cancel', 'Cancel')}
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(() =>
                  actions.setCommander(member.isCommander ? null : member.memberId)
                )
              }
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              <span>{t('tower.actions.confirm', 'Confirm')}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={activeDialog === 'remove'} onOpenChange={(open) => !open && closeCleanly()}>
        <DialogContent
          size="confirm"
          busy={busy}
          initialFocus="cancel"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <DialogHeader>
            <DialogTitle>
              {t('tower.badgeMenu.removeTitle', 'Remove {{name}} from office?', {
                name: member.name
              })}
            </DialogTitle>
            <DialogDescription>
              {t(
                'tower.badgeMenu.removeSafeNotice',
                'This only removes the member from the Pixel Office display. It does not delete the bot, workspace, or session history, and will not stop any running process.'
              )}
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              data-dialog-cancel=""
              disabled={busy}
              onClick={closeCleanly}
            >
              {t('tower.actions.cancel', 'Cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() =>
                void runAction(
                  () => actions.removeFromOffice(member.memberId),
                  () => onRemoved?.(member.memberId)
                )
              }
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
              <span>{t('tower.badgeMenu.removeConfirm', 'Remove from office')}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
