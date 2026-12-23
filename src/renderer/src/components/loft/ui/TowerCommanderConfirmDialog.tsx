import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import type { TowerActionResult } from '../tower-view-contract'
import { runWithFinally, towerActionErrorMessage } from './tower-presentation'

export type TowerCommanderConfirmDialogProps = {
  open: boolean
  memberId: string
  memberName: string
  isCommander: boolean
  setCommander: (memberId: string | null) => Promise<TowerActionResult>
  onClose: () => void
  onCloseAutoFocus?: (event: Event) => void
}

/** Shared confirm dialog for setting or clearing the Pixel Office commander (used by Pixel Office badges and the Office chat header). */
export function TowerCommanderConfirmDialog({
  open,
  memberId,
  memberName,
  isCommander,
  setCommander,
  onClose,
  onCloseAutoFocus
}: TowerCommanderConfirmDialogProps): React.JSX.Element {
  const t = useTranslate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const closeCleanly = (): void => {
    if (busy) {
      return
    }
    setError(null)
    onClose()
  }

  const handleConfirm = async (): Promise<void> => {
    if (busy) {
      return
    }
    setBusy(true)
    setError(null)
    await runWithFinally(
      async () => {
        try {
          const result = await setCommander(isCommander ? null : memberId)
          if (result.ok) {
            onClose()
          } else if (result.reason === 'gone' && !isCommander) {
            toast.error(
              t('office.chat.commanderTargetGone', 'That person is no longer in the office.')
            )
            onClose()
          } else {
            setError(towerActionErrorMessage(result.reason, result.message, t))
          }
        } catch {
          setError(towerActionErrorMessage('failed', null, t))
        }
      },
      () => setBusy(false)
    )
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => !nextOpen && closeCleanly()}>
      <DialogContent size="confirm" busy={busy} onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>
            {isCommander
              ? t('tower.badgeMenu.clearCommanderTitle', 'Clear commander role?')
              : t('tower.badgeMenu.setCommanderTitle', 'Set {{name}} as commander?', {
                  name: memberName
                })}
          </DialogTitle>
          <DialogDescription>
            {isCommander
              ? t(
                  'tower.badgeMenu.clearCommanderDesc',
                  'The top-floor commander office will stay open until you assign another member.'
                )
              : t(
                  'tower.badgeMenu.setCommanderDesc',
                  '{{name}} will move to the top-floor commander office. Their employee ID stays the same.',
                  { name: memberName }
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
          <Button type="button" disabled={busy} onClick={() => void handleConfirm()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
            <span>{t('tower.actions.confirm', 'Confirm')}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
