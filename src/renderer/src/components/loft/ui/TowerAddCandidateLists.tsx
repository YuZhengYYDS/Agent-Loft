import { Loader2, TerminalSquare } from 'lucide-react'
import { BotAvatar } from '@/components/bots/BotAvatar'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { TowerBotCandidate, TowerSessionCandidate } from '../tower-view-contract'
import { TowerStatusGlyph } from './TowerBrandIcon'
import { towerStatusLabel } from './tower-presentation'

export function TowerBotCandidateList({
  candidates,
  busy,
  error,
  onAddBot
}: {
  candidates: readonly TowerBotCandidate[]
  busy: boolean
  error: string | null
  onAddBot: (bot: TowerBotCandidate) => void
}): React.JSX.Element {
  const t = useTranslate()

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {error && (
        <p role="alert" className="shrink-0 text-xs text-destructive">
          {error}
        </p>
      )}
      {candidates.length === 0 ? (
        <p className="rounded-lg border border-border bg-muted/40 px-3 py-6 text-center text-xs text-muted-foreground">
          {t('tower.addMember.noBots', 'All available bots are already seated in the office.')}
        </p>
      ) : (
        <div
          data-tower-bot-candidates-scroll=""
          className="scrollbar-sleek min-h-0 max-h-64 flex-1 space-y-1.5 overflow-y-auto"
        >
          {candidates.map((bot) => (
            <div
              key={`${bot.hostId}:${bot.botId}`}
              data-tower-bot-candidate={`${bot.hostId}:${bot.botId}`}
              className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2"
            >
              <BotAvatar bot={bot.avatar} className="size-8 shrink-0 rounded-md" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-semibold text-foreground">{bot.name}</span>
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
          ))}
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
    <div
      data-tower-session-candidates-scroll=""
      className="scrollbar-sleek min-h-0 max-h-64 flex-1 space-y-1.5 overflow-y-auto"
    >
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
