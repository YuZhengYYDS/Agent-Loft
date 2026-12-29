import { memo } from 'react'
import {
  ArrowUpRight,
  Clock,
  FolderOpen,
  HelpCircle,
  MessagesSquare,
  TerminalSquare
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type {
  TowerCommanderBoard as TowerCommanderBoardData,
  TowerMemberView
} from '../tower-view-contract'
import { TowerStatusGlyph } from './TowerBrandIcon'
import { towerTaskRenderKey } from '../data/tower-tasks'
import { TowerCommanderBoard } from './TowerCommanderBoard'
import {
  formatTowerTaskTitle,
  towerSessionOriginLabel,
  towerStatusLabel,
  towerTaskStateLabel
} from './tower-presentation'

export type TowerMemberDetailsProps = {
  member: TowerMemberView
  members: readonly TowerMemberView[]
  commanderBoard: TowerCommanderBoardData | null
  liveEvents: readonly TowerCollabEvent[]
  memberNameById: ReadonlyMap<string, string>
  sessionClosedNotice: boolean
  notice: string | null
  boardRef?: React.RefObject<HTMLElement | null>
  onOpenSession: (sessionId: string) => void
  onOpenHome: (memberId: string) => void
  onSelectMember: (memberId: string) => void
}

export const TowerMemberDetails = memo(function TowerMemberDetails({
  member,
  members,
  commanderBoard,
  liveEvents,
  memberNameById,
  sessionClosedNotice,
  notice,
  boardRef,
  onOpenSession,
  onOpenHome,
  onSelectMember
}: TowerMemberDetailsProps): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()

  return (
    <div className="mx-auto mt-4 flex w-full max-w-[332px] flex-col gap-3">
      {notice && (
        <p
          role="status"
          className="rounded-lg border border-border bg-muted/60 px-3 py-2 text-xs text-foreground"
        >
          {notice}
        </p>
      )}

      {member.pendingQuestion && (
        <section
          role="region"
          aria-label={t('tower.details.pendingQuestion', 'Pending question')}
          className="rounded-xl border border-status-warning-border bg-status-warning-background p-3.5 text-status-warning-foreground"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <HelpCircle aria-hidden="true" className="size-3.5 shrink-0" />
            <span>{t('tower.details.pendingQuestion', 'Pending question')}</span>
          </div>
          <p className="mt-1.5 break-words text-xs leading-relaxed">{member.pendingQuestion}</p>
        </section>
      )}

      {(member.task || member.workspace || member.updatedAt !== null) && (
        <section className="tower-section-card overflow-hidden rounded-xl">
          <div className="tower-section-header px-3.5 py-2 text-xs font-semibold">
            {t('tower.details.currentTask', 'Current task')}
          </div>
          <div className="space-y-2.5 px-3.5 py-3">
            {member.task ? (
              <p className="break-words text-sm leading-snug font-medium text-foreground">
                {formatTowerTaskTitle(member.task, t)}
              </p>
            ) : (
              <p className="text-sm leading-snug text-muted-foreground">
                {t('tower.details.noCurrentTask', 'None')}
              </p>
            )}
            {(member.workspace || member.updatedAt !== null) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                {member.workspace && (
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <FolderOpen aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="truncate font-mono text-2xs">{member.workspace}</span>
                  </span>
                )}
                {member.updatedAt !== null && (
                  <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
                    <Clock aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="text-2xs">
                      {formatUiShortTimeAgo(member.updatedAt, locale)}
                    </span>
                  </span>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={() => onOpenHome(member.memberId)}
        className="tower-brand-btn flex h-10 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold shadow-xs"
      >
        <span>{t('tower.actions.returnToSession', 'Return to session')}</span>
        <ArrowUpRight aria-hidden="true" className="size-4" />
      </button>

      {sessionClosedNotice && (
        <p
          role="status"
          className="rounded-lg border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground"
        >
          {t('tower.session.closedNotice', 'This session is closed or no longer available.')}
        </p>
      )}

      {member.sessions.length > 0 && (
        <section className="tower-section-card overflow-hidden rounded-xl">
          <div className="tower-section-header flex items-center justify-between px-3.5 py-2 text-xs font-semibold">
            <span>{t('tower.details.sessions', 'Sessions')}</span>
            <span className="tabular-nums">{member.sessions.length}</span>
          </div>
          <div className="divide-y divide-border p-1">
            {member.sessions.map((session) => {
              const Icon = session.kind === 'terminal' ? TerminalSquare : MessagesSquare
              const originLabel = towerSessionOriginLabel(session.origin, t)
              const sessionTitle = session.homeChat
                ? t('bots.chats.home', 'Home Chat')
                : session.title
              return (
                <button
                  key={session.id}
                  type="button"
                  data-tower-session={session.id}
                  data-tower-session-origin={session.origin}
                  onClick={() => onOpenSession(session.id)}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Icon
                    aria-hidden="true"
                    className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-1.5">
                      <span className="break-words text-xs font-medium text-foreground">
                        {sessionTitle}
                      </span>
                      {originLabel && (
                        <Badge variant="secondary" className="shrink-0">
                          {originLabel}
                        </Badge>
                      )}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <TowerStatusGlyph status={session.status} compact />
                        <span>{towerStatusLabel(session.status, t)}</span>
                      </span>
                      <span className="truncate font-mono">{session.workspace}</span>
                    </span>
                  </span>
                  <ArrowUpRight
                    aria-hidden="true"
                    className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                  />
                </button>
              )
            })}
          </div>
        </section>
      )}

      {member.isCommander && commanderBoard && (
        <TowerCommanderBoard
          board={commanderBoard}
          members={members}
          memberNameById={memberNameById}
          liveEvents={liveEvents}
          boardRef={boardRef}
          onSelectMember={onSelectMember}
        />
      )}

      {member.recentTasks.length > 0 && (
        <section className="tower-section-card overflow-hidden rounded-xl">
          <div className="tower-section-header flex items-center justify-between px-3.5 py-2 text-xs font-semibold">
            <span>{t('tower.details.recentTasks', 'Recent tasks')}</span>
            <span className="tabular-nums">{member.recentTasks.length}</span>
          </div>
          <ul className="space-y-1 p-2">
            {member.recentTasks.map((task) => (
              <li
                key={towerTaskRenderKey(task)}
                className="flex items-start gap-2 rounded-md px-1.5 py-1.5 text-xs"
              >
                <TowerStatusGlyph status={task.state} compact />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium text-foreground">
                    {formatTowerTaskTitle(task.title, t)}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-2xs text-muted-foreground">
                    <span>{towerTaskStateLabel(task.state, t)}</span>
                    {task.at !== null && <span>· {formatUiShortTimeAgo(task.at, locale)}</span>}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
})
