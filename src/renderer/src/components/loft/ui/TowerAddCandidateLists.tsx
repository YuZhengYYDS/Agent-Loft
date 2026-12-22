import { Bot as BotIcon, Loader2, TerminalSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { PixelPeople } from '@/lib/pixel-people/pixel-people-contract'
import { parseBotAvatar } from '../../../../../shared/bot-avatar'
import type { TowerBotCandidate, TowerSessionCandidate } from '../tower-view-contract'
import { TowerStatusGlyph } from './TowerBrandIcon'
import { computeIntegerPortraitMetrics, towerStatusLabel } from './tower-ui-helpers'
import { useTowerDevicePixelRatio } from './use-tower-dpr'

const CANDIDATE_AVATAR_PX = 32

export function TowerBotCandidateList({
  candidates,
  people,
  busy,
  error,
  onAddBot
}: {
  candidates: readonly TowerBotCandidate[]
  people: PixelPeople
  busy: boolean
  error: string | null
  onAddBot: (bot: TowerBotCandidate) => void
}): React.JSX.Element {
  const t = useTranslate()
  const dpr = useTowerDevicePixelRatio()
  const { scale, cssSize } = computeIntegerPortraitMetrics(
    people.portraitSize('icon'),
    CANDIDATE_AVATAR_PX,
    dpr
  )

  return (
    <div className="space-y-2">
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      {candidates.length === 0 ? (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-6 text-center text-xs text-muted-foreground">
          {t('tower.addMember.noBots', 'All available bots are already seated in the office.')}
        </p>
      ) : (
        <div className="max-h-64 space-y-1.5 overflow-y-auto scrollbar-sleek">
          {candidates.map((bot) => {
            const parsed = parseBotAvatar(bot.avatar.avatar)
            const portraitSrc =
              parsed?.kind === 'mascot'
                ? people.portraitUrl({ mascotId: parsed.id, outfit: null }, 'icon', scale)
                : null
            return (
              <div
                key={`${bot.hostId}:${bot.botId}`}
                className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2"
              >
                {portraitSrc ? (
                  <span
                    className="tower-portrait-frame flex shrink-0 items-center justify-center overflow-hidden rounded-md"
                    style={{
                      width: CANDIDATE_AVATAR_PX,
                      height: CANDIDATE_AVATAR_PX,
                      backgroundColor: bot.avatar.avatarColor ?? undefined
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
                ) : (
                  <BotIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold text-foreground">
                      {bot.name}
                    </span>
                    {bot.employeeNo && (
                      <span className="rounded bg-muted px-1.5 py-0.25 font-mono text-3xs text-muted-foreground">
                        {bot.employeeNo}
                      </span>
                    )}
                  </div>
                  {bot.agentLabel && (
                    <div className="text-2xs text-muted-foreground">{bot.agentLabel}</div>
                  )}
                </div>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => onAddBot(bot)}
                >
                  {busy ? <Loader2 className="size-3 animate-spin" /> : null}
                  <span>{t('tower.addMember.addButton', 'Add')}</span>
                </Button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function sessionCandidateCompositeKey(session: {
  hostId: string
  sessionKey: string
}): string {
  return `${session.hostId}:${session.sessionKey}`
}

export function TowerSessionCandidateList({
  candidates,
  busy,
  onSelect
}: {
  candidates: readonly TowerSessionCandidate[]
  busy: boolean
  onSelect: (session: TowerSessionCandidate) => void
}): React.JSX.Element {
  const t = useTranslate()
  if (candidates.length === 0) {
    return (
      <p className="rounded-lg border border-border bg-muted/40 px-3 py-6 text-center text-xs text-muted-foreground">
        {t('tower.addMember.noSessions', 'No standalone sessions are available to add.')}
      </p>
    )
  }
  return (
    <div className="max-h-64 space-y-1.5 overflow-y-auto scrollbar-sleek">
      {candidates.map((session) => {
        const compositeKey = sessionCandidateCompositeKey(session)
        return (
          <button
            key={compositeKey}
            type="button"
            disabled={busy}
            onClick={() => onSelect(session)}
            className="flex w-full items-start gap-2.5 rounded-lg border border-border px-3 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <TerminalSquare
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold text-foreground">
                {session.title}
              </span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-2xs text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <TowerStatusGlyph status={session.status} compact />
                  <span>{towerStatusLabel(session.status, t)}</span>
                </span>
                <span>{session.agentLabel}</span>
                {session.model && <span>· {session.model}</span>}
                <span className="truncate font-mono">· {session.workspace}</span>
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
