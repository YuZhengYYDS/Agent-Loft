// Pixel-only avatar picker modal for session members (character, background color, and 9 pixel outfits — no upload/generate).
import { useRef, useState } from 'react'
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
  mascotAvatar,
  PICKABLE_BOT_MASCOT_IDS,
  type BotMascotId
} from '../../../../../shared/bot-avatar'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../../shared/bots/bot-avatar-color'
import { wornBotOutfit, type BotAvatarOutfit } from '../../../../../shared/bots/bot-avatar-outfit'
import { avatarMascotId } from '../../../../../shared/tower/tower-stand-in-mascot'
import type { TowerMemberProfile } from '../../../../../shared/tower/tower-state-contract'
import type { TowerActions, TowerMemberView } from '../tower-view-contract'
import { runWithFinally, towerActionErrorMessage } from './tower-presentation'

function sameDisplayedAvatarColor(a: string | null, b: string | null): boolean {
  return (
    (a ?? DEFAULT_BOT_AVATAR_COLOR).toLowerCase() === (b ?? DEFAULT_BOT_AVATAR_COLOR).toLowerCase()
  )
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
  const tileRefs = useRef<Map<BotMascotId, HTMLButtonElement>>(new Map())

  const liveMascot: BotMascotId = avatarMascotId(member.avatar.avatar) ?? member.person.mascotId
  const liveColor: string | null = member.avatar.avatarColor ?? null
  const liveOutfit: BotAvatarOutfit | null = wornBotOutfit(member.avatar.avatarOutfit)

  // Undefined draft means untouched and follows live member updates; defined draft holds the user's explicit choice.
  const [avatarDraft, setAvatarDraft] = useState<BotMascotId | undefined>(undefined)
  const [colorDraft, setColorDraft] = useState<string | null | undefined>(undefined)
  const [outfitDraft, setOutfitDraft] = useState<BotAvatarOutfit | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const displayedMascot = avatarDraft ?? liveMascot
  const displayedColor = colorDraft !== undefined ? colorDraft : liveColor
  const displayedOutfit = outfitDraft !== undefined ? outfitDraft : liveOutfit
  const isRetiredCurrent = !PICKABLE_BOT_MASCOT_IDS.includes(displayedMascot)

  const pickMascot = (mascotId: BotMascotId): void => {
    setAvatarDraft(mascotId === liveMascot ? undefined : mascotId)
  }

  const pickColor = (color: string | null): void => {
    setColorDraft(sameDisplayedAvatarColor(color, liveColor) ? undefined : color)
  }

  const pickOutfit = (outfit: BotAvatarOutfit | null): void => {
    setOutfitDraft(outfit === liveOutfit ? undefined : outfit)
  }

  const handleGridKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
      return
    }
    event.preventDefault()
    const total = PICKABLE_BOT_MASCOT_IDS.length
    if (total === 0) {
      return
    }
    const currentIdx = PICKABLE_BOT_MASCOT_IDS.indexOf(displayedMascot)
    const step = event.key === 'ArrowLeft' ? -1 : 1
    const nextIdx = currentIdx === -1 ? 0 : (currentIdx + step + total) % total
    const nextMascot = PICKABLE_BOT_MASCOT_IDS[nextIdx]
    pickMascot(nextMascot)
    const nextButton = tileRefs.current.get(nextMascot)
    if (nextButton) {
      nextButton.focus()
      if (typeof nextButton.scrollIntoView === 'function') {
        nextButton.scrollIntoView({ block: 'nearest' })
      }
    }
  }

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
    const patch: Partial<TowerMemberProfile> = {}
    if (avatarDraft !== undefined && avatarDraft !== liveMascot) {
      patch.avatar = mascotAvatar(avatarDraft)
    }
    if (colorDraft !== undefined && !sameDisplayedAvatarColor(colorDraft, liveColor)) {
      patch.avatarColor = colorDraft
    }
    if (outfitDraft !== undefined && outfitDraft !== liveOutfit) {
      patch.avatarOutfit = outfitDraft
    }
    if (Object.keys(patch).length === 0) {
      onClose()
      return
    }
    setBusy(true)
    setError(null)
    await runWithFinally(
      async () => {
        try {
          const result = await actions.setProfile(member.memberId, patch)
          if (result.ok) {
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
    <Dialog open={open} onOpenChange={(next) => !next && closeCleanly()}>
      <DialogContent
        size="list"
        busy={busy}
        data-tower-session-avatar-dialog=""
        className="flex max-h-[calc(100%-1.5rem)] flex-col overflow-hidden"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DialogHeader className="shrink-0">
          <DialogTitle>{t('tower.badgeMenu.changeAvatarTitle', 'Choose pixel avatar')}</DialogTitle>
          <DialogDescription>
            {t('tower.badgeMenu.changeAvatarHint', 'Updates {{name}} in the office and badge.', {
              name: member.name
            })}
          </DialogDescription>
        </DialogHeader>

        <TooltipProvider skipDelayDuration={300}>
          <div
            data-tower-avatar-scroll=""
            className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-0.5 py-1"
          >
            <div className="flex flex-col items-center gap-3">
              <div className="flex flex-col items-center gap-1.5">
                <div
                  data-tower-avatar-preview={displayedMascot}
                  data-tower-avatar-color={displayedColor ?? ''}
                  data-tower-avatar-outfit={displayedOutfit ?? ''}
                >
                  <PixelMascotTile
                    id={displayedMascot}
                    color={displayedColor}
                    outfit={displayedOutfit}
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
                data-tower-mascot-grid=""
                onKeyDown={handleGridKeyDown}
                className="grid w-full max-w-[380px] grid-cols-[repeat(auto-fill,40px)] justify-center gap-1.5 rounded-lg border border-border/70 bg-muted/25 p-1.5"
              >
                {PICKABLE_BOT_MASCOT_IDS.map((mascotId) => {
                  const active = displayedMascot === mascotId
                  return (
                    <button
                      key={mascotId}
                      ref={(node) => {
                        if (node) {
                          tileRefs.current.set(mascotId, node)
                        } else {
                          tileRefs.current.delete(mascotId)
                        }
                      }}
                      type="button"
                      disabled={busy}
                      autoFocus={active}
                      data-tower-mascot={mascotId}
                      aria-label={mascotId}
                      aria-pressed={active}
                      onClick={() => pickMascot(mascotId)}
                      className={cn(
                        'flex size-10 cursor-pointer items-center justify-center rounded-lg outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
                        active
                          ? 'ring-2 ring-foreground ring-offset-1 ring-offset-popover'
                          : 'opacity-85 hover:opacity-100'
                      )}
                    >
                      <PixelMascotTile
                        id={mascotId}
                        color={displayedColor}
                        outfit={null}
                        size="small"
                        className="size-9 rounded-md"
                      />
                    </button>
                  )
                })}
              </div>

              <BotPictureLook
                id={displayedMascot}
                color={displayedColor}
                onColorChange={pickColor}
                outfit={displayedOutfit}
                onOutfitChange={pickOutfit}
                outfitsOpen
              />
            </div>
          </div>
        </TooltipProvider>

        {error && (
          <p role="alert" className="shrink-0 text-xs text-destructive">
            {error}
          </p>
        )}

        <DialogFooter className="shrink-0">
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
