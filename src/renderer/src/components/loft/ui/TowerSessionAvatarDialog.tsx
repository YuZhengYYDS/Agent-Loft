// Pixel-only avatar picker modal for session members (character, background color, and 9 pixel outfits — no upload/generate).
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { BotPictureLook } from '@/components/bots/BotPictureLook'
import { PixelMascotTile } from '@/components/bots/PixelMascotTile'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  PICKABLE_BOT_MASCOT_IDS,
  parseBotAvatar,
  type BotMascotId
} from '../../../../../shared/bot-avatar'
import {
  BOT_AVATAR_OUTFITS,
  type BotAvatarOutfit
} from '../../../../../shared/bots/bot-avatar-outfit'
import type { TowerActions, TowerMemberView } from '../tower-view-contract'
import { towerActionErrorMessage } from './tower-ui-helpers'

function initialSessionMascot(member: TowerMemberView): BotMascotId {
  const parsed = parseBotAvatar(member.avatar.avatar)
  if (parsed?.kind === 'mascot') {
    return parsed.id
  }
  return member.person.mascotId
}

export type TowerSessionAvatarDialogProps = {
  open: boolean
  member: TowerMemberView
  actions: Pick<TowerActions, 'setProfile'>
  onClose: () => void
  onCloseAutoFocus?: (event: Event) => void
}

export function TowerSessionAvatarDialog({
  open,
  member,
  actions,
  onClose,
  onCloseAutoFocus
}: TowerSessionAvatarDialogProps): React.JSX.Element {
  const t = useTranslate()
  const [selectedMascot, setSelectedMascot] = useState<BotMascotId>(() =>
    initialSessionMascot(member)
  )
  const [selectedColor, setSelectedColor] = useState<string | null>(
    () => member.avatar.avatarColor ?? null
  )
  const [selectedOutfit, setSelectedOutfit] = useState<BotAvatarOutfit | null>(
    () =>
      BOT_AVATAR_OUTFITS.find((item) => item === member.avatar.avatarOutfit) ??
      member.person.outfit ??
      null
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isRetiredCurrent = !PICKABLE_BOT_MASCOT_IDS.includes(selectedMascot)

  const closeCleanly = (): void => {
    if (busy) {
      return
    }
    setError(null)
    onClose()
  }

  const handleSave = async (): Promise<void> => {
    if (busy) {
      return
    }
    setBusy(true)
    setError(null)
    try {
      const result = await actions.setProfile(member.memberId, {
        avatar: `mascot:${selectedMascot}`,
        avatarColor: selectedColor,
        avatarOutfit: selectedOutfit
      })
      if (result.ok) {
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

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeCleanly()}>
      <DialogContent
        size="list"
        busy={busy}
        data-tower-session-avatar-dialog=""
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader>
          <DialogTitle>{t('tower.badgeMenu.changeAvatarTitle', 'Choose pixel avatar')}</DialogTitle>
          <DialogDescription>
            {t('tower.badgeMenu.changeAvatarHint', 'Updates {{name}} in the office and badge.', {
              name: member.name
            })}
          </DialogDescription>
        </DialogHeader>

        <TooltipProvider skipDelayDuration={300}>
          <div className="flex flex-col items-center gap-3">
            <div className="flex flex-col items-center gap-1.5">
              <div data-tower-avatar-preview={selectedMascot}>
                <PixelMascotTile
                  id={selectedMascot}
                  color={selectedColor}
                  outfit={selectedOutfit}
                  size="large"
                  className="size-24 rounded-xl"
                />
              </div>
              {isRetiredCurrent ? (
                <span
                  data-tower-avatar-retired=""
                  className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-2xs font-medium text-muted-foreground"
                >
                  {t('bots.new.retiredAvatar', 'Current avatar (retired)')}
                </span>
              ) : null}
            </div>

            <div
              role="group"
              aria-label={t('bots.new.characterGrid', 'Choose character')}
              className="scrollbar-sleek grid max-h-[196px] w-fit grid-cols-8 justify-items-center gap-1.5 overflow-y-auto rounded-lg border border-border/70 bg-muted/25 p-1.5"
            >
              {PICKABLE_BOT_MASCOT_IDS.map((mascotId) => {
                const active = selectedMascot === mascotId
                return (
                  <button
                    key={mascotId}
                    type="button"
                    disabled={busy}
                    autoFocus={active}
                    data-tower-mascot={mascotId}
                    aria-label={mascotId}
                    aria-pressed={active}
                    onClick={() => setSelectedMascot(mascotId)}
                    className={cn(
                      'flex size-10 cursor-pointer items-center justify-center rounded-lg outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
                      active
                        ? 'ring-2 ring-foreground ring-offset-1 ring-offset-popover'
                        : 'opacity-85 hover:opacity-100'
                    )}
                  >
                    <PixelMascotTile
                      id={mascotId}
                      color={selectedColor}
                      outfit={null}
                      size="small"
                      className="size-9 rounded-md"
                    />
                  </button>
                )
              })}
            </div>

            <BotPictureLook
              id={selectedMascot}
              color={selectedColor}
              onColorChange={setSelectedColor}
              outfit={selectedOutfit}
              onOutfitChange={setSelectedOutfit}
              outfitsOpen
            />
          </div>
        </TooltipProvider>

        {error && (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" disabled={busy} onClick={closeCleanly}>
            {t('tower.actions.cancel', 'Cancel')}
          </Button>
          <Button type="button" disabled={busy} onClick={() => void handleSave()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
            <span>{t('tower.actions.save', 'Save')}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
