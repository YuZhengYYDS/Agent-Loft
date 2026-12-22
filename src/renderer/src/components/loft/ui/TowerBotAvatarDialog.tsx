// Isolated Bot/Commander avatar modal inside Living Pixel Tower: the single authorized Bot-catalog lookup in loft/ui.
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useGenerateFace } from '@/components/bots/AvatarGenerateFace'
import {
  BOT_PICTURE_DROP_OUTLINE,
  BotPicturePicker,
  pictureTakesLook
} from '@/components/bots/BotPicturePicker'
import { canCheckRevision, failedForToast } from '@/components/bots/avatar-generation-request-apply'
import { updateBotReporting } from '@/components/bots/bot-update-reporting'
import { useBotPictureSetting } from '@/components/settings/bots/use-bot-picture-setting'
import { useTranslate } from '@/i18n/use-translate'
import { useHostBots } from '@/lib/bot-catalog'
import { useBotHostHas } from '@/lib/bot-host-status'
import { cn } from '@/lib/class-names'
import {
  BOTS_AVATAR_COLOR_RUNTIME_CAPABILITY,
  BOTS_AVATAR_OUTFIT_RUNTIME_CAPABILITY,
  BOTS_SLACK_ICON_RUNTIME_CAPABILITY
} from '../../../../../shared/bot-runtime-capabilities'
import type { Bot } from '../../../../../shared/bot-types'
import {
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import type { TowerMemberView } from '../tower-view-contract'

function hasBotRuntimeBridge(): boolean {
  return typeof window !== 'undefined' && typeof window.api?.runtime?.call === 'function'
}

function TowerBotAvatarEditor({
  bot,
  onDone
}: {
  bot: Bot
  onDone: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const colors = useBotHostHas(bot.hostId, BOTS_AVATAR_COLOR_RUNTIME_CAPABILITY)
  const outfits = useBotHostHas(bot.hostId, BOTS_AVATAR_OUTFIT_RUNTIME_CAPABILITY)
  const slackIcon = useBotHostHas(bot.hostId, BOTS_SLACK_ICON_RUNTIME_CAPABILITY)
  const picture = useBotPictureSetting(bot, (updates) => updateBotReporting(bot, updates))
  const look = pictureTakesLook(picture.value, picture.custom)

  const slackNote = (onGenerate: boolean): React.ReactNode =>
    bot.slack && look && !onGenerate && !slackIcon && (outfits || colors) ? (
      <p className="text-center text-xs text-muted-foreground">
        {outfits
          ? t('settings.bots.avatarSlackNote', 'Slack gets the picture, not the color or outfit.')
          : t('settings.bots.avatarSlackNoteColor', 'Slack gets the picture, not the color.')}
      </p>
    ) : null

  const face = useGenerateFace(
    (made, apply) => {
      if (!apply || canCheckRevision(bot)) {
        return
      }
      picture.upload(made.png, -1)
    },
    undefined,
    {
      owner: () => ({ kind: 'bot', bot }),
      background: true,
      onFailed: () => {
        failedForToast(bot.name)
      }
    }
  )

  return (
    <div className={cn(BOT_PICTURE_DROP_OUTLINE, 'mx-auto w-full max-w-[296px] py-1')}>
      <BotPicturePicker
        value={picture.value}
        custom={picture.custom}
        onChange={picture.pick}
        onUpload={picture.upload}
        onUndo={picture.undo}
        color={picture.color}
        onColorChange={colors ? picture.pickColor : undefined}
        outfit={picture.outfit}
        onOutfitChange={outfits ? picture.pickOutfit : undefined}
        footer={slackNote}
        generate={face}
        onIntakeStart={picture.beginIntake}
        onDone={onDone}
      />
    </div>
  )
}

export type TowerBotAvatarDialogProps = {
  open: boolean
  member: TowerMemberView
  onClose: () => void
  onCloseAutoFocus?: (event: Event) => void
}

export function TowerBotAvatarDialog({
  open,
  member,
  onClose,
  onCloseAutoFocus
}: TowerBotAvatarDialogProps): React.JSX.Element {
  const t = useTranslate()
  const botSource = member.source.kind === 'bot' ? member.source : null
  const parsedHost = botSource ? parseExecutionHostId(botSource.hostId) : null
  const canReadCatalog = open && botSource !== null && parsedHost !== null && hasBotRuntimeBridge()
  const hostBots = useHostBots(parsedHost?.id ?? LOCAL_EXECUTION_HOST_ID, canReadCatalog)
  const bot =
    canReadCatalog && botSource !== null
      ? (hostBots.find((entry) => entry.id === botSource.botId) ?? null)
      : null

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        size="confirm"
        data-tower-bot-avatar-dialog=""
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

        <div
          data-tower-avatar-scroll=""
          className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-0.5 py-1"
        >
          {bot ? (
            <TowerBotAvatarEditor bot={bot} onDone={onClose} />
          ) : (
            <div
              role="status"
              data-tower-bot-avatar-unavailable=""
              className="flex flex-col items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-6 text-center text-xs text-muted-foreground"
            >
              <AlertCircle aria-hidden="true" className="size-5 text-muted-foreground" />
              <p>
                {t(
                  'tower.badgeMenu.botAvatarUnavailable',
                  'Bot avatar editing is unavailable in this environment.'
                )}
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" onClick={onClose}>
            {t('tower.actions.done', 'Done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
