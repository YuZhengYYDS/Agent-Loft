import { memo } from 'react'
import {
  ArrowUpRight,
  Clock,
  FolderOpen,
  HelpCircle,
  MessagesSquare,
  TerminalSquare
} from 'lucide-react'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { TowerCommanderBoard, TowerMemberView, TowerTaskRecord } from '../tower-view-contract'
import { TowerStatusGlyph } from './TowerBrandIcon'
import { towerStatusLabel, towerTaskStateLabel } from './tower-ui-helpers'

export type TowerMemberDetailsProps = {
  member: TowerMemberView
  commanderBoard: TowerCommanderBoard | null
  memberNameById: ReadonlyMap<string, string>
  sessionClosedNotice: boolean
  onOpenSession: (sessionId: string) => void
  onOpenHome: (memberId: string) => void
  onSelectMember: (memberId: string) => void
}

function TaskListSection({
  title,
  tasks,
  emptyLabel,
  locale,
  memberNameById,
  onSelectMember
}: {
  title: string
  tasks: readonly TowerTaskRecord[]
  emptyLabel: string
  locale: string
  memberNameById: ReadonlyMap<string, string>
  onSelectMember: (memberId: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-2xs font-semibold tracking-wide text-muted-foreground uppercase">
        <span>{title}</span>
        <span className="tabular-nums">{tasks.length}</span>
      </div>
      {tasks.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="space-y-1">
          {tasks.map((task) => {
            const assigneeName =
              (task.assigneeMemberId ? memberNameById.get(task.assigneeMemberId) : null) ??
              task.assigneeLabel
            const rowContent = (
              <>
                <TowerStatusGlyph status={task.state} compact />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-xs font-medium text-foreground">
                    {task.title}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-2xs text-muted-foreground">
                    <span>{towerTaskStateLabel(task.state, t)}</span>
                    {assigneeName && <span>· {assigneeName}</span>}
                    {task.at !== null && <span>· {formatUiShortTimeAgo(task.at, locale)}</span>}
                  </span>
                </span>
              </>
            )
            return (
              <li key={task.id}>
                {task.assigneeMemberId ? (
                  <button
                    type="button"
                    onClick={() => onSelectMember(task.assigneeMemberId!)}
                    className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {rowContent}
                  </button>
                ) : (
                  <div className="flex items-start gap-2 px-2 py-1.5">{rowContent}</div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function CommanderBoardCard({
  board,
  locale,
  memberNameById,
  onSelectMember
}: {
  board: TowerCommanderBoard
  locale: string
  memberNameById: ReadonlyMap<string, string>
  onSelectMember: (memberId: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const hasAnySection =
    board.coordinating !== null ||
    board.subtasks !== null ||
    board.completed !== null ||
    board.failed !== null ||
    board.dispatches !== null
  if (!hasAnySection) {
    return null
  }
  return (
    <section className="tower-section-card overflow-hidden rounded-xl">
      <div className="tower-section-header px-3.5 py-2 text-xs font-semibold">
        {t('tower.board.title', 'Team coordination')}
      </div>
      <div className="space-y-3 px-3.5 py-3">
        {board.coordinating !== null && (
          <TaskListSection
            title={t('tower.board.coordinating', 'Coordinating')}
            tasks={board.coordinating}
            emptyLabel={t('tower.board.emptyCoordinating', 'No active coordination tasks')}
            locale={locale}
            memberNameById={memberNameById}
            onSelectMember={onSelectMember}
          />
        )}
        {board.subtasks !== null && (
          <TaskListSection
            title={t('tower.board.subtasks', 'Subtasks')}
            tasks={board.subtasks}
            emptyLabel={t('tower.board.emptySubtasks', 'No active subtasks')}
            locale={locale}
            memberNameById={memberNameById}
            onSelectMember={onSelectMember}
          />
        )}
        {board.failed !== null && (
          <TaskListSection
            title={t('tower.board.failed', 'Failed')}
            tasks={board.failed}
            emptyLabel={t('tower.board.emptyFailed', 'No failed tasks')}
            locale={locale}
            memberNameById={memberNameById}
            onSelectMember={onSelectMember}
          />
        )}
        {board.completed !== null && (
          <TaskListSection
            title={t('tower.board.completed', 'Completed')}
            tasks={board.completed}
            emptyLabel={t('tower.board.emptyCompleted', 'No completed tasks')}
            locale={locale}
            memberNameById={memberNameById}
            onSelectMember={onSelectMember}
          />
        )}
        {board.dispatches !== null && (
          <TaskListSection
            title={t('tower.board.dispatches', 'Recent dispatches')}
            tasks={board.dispatches}
            emptyLabel={t('tower.board.emptyDispatches', 'No dispatches yet')}
            locale={locale}
            memberNameById={memberNameById}
            onSelectMember={onSelectMember}
          />
        )}
      </div>
    </section>
  )
}

export const TowerMemberDetails = memo(function TowerMemberDetails({
  member,
  commanderBoard,
  memberNameById,
  sessionClosedNotice,
  onOpenSession,
  onOpenHome,
  onSelectMember
}: TowerMemberDetailsProps): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()

  return (
    <div className="mx-auto mt-4 flex w-full max-w-[332px] flex-col gap-3">
      {/* Pending question (omitted when null) */}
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

      {/* Current task card + workspace / updated metadata (omitted when all null) */}
      {(member.task || member.workspace || member.updatedAt !== null) && (
        <section className="tower-section-card overflow-hidden rounded-xl">
          <div className="tower-section-header px-3.5 py-2 text-xs font-semibold">
            {t('tower.details.currentTask', 'Current task')}
          </div>
          <div className="space-y-2.5 px-3.5 py-3">
            {member.task && (
              <p className="break-words text-sm leading-snug font-medium text-foreground">
                {member.task}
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
                    <Clock aria-hidden="true" className="size-3 shrink-0" />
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

      {/* Primary return-to-session CTA matching reference.png placement */}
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

      {/* Linked sessions (omitted when empty) */}
      {member.sessions.length > 0 && (
        <section className="tower-section-card overflow-hidden rounded-xl">
          <div className="tower-section-header flex items-center justify-between px-3.5 py-2 text-xs font-semibold">
            <span>{t('tower.details.sessions', 'Sessions')}</span>
            <span className="tabular-nums">{member.sessions.length}</span>
          </div>
          <div className="divide-y divide-border p-1">
            {member.sessions.map((session) => {
              const Icon = session.kind === 'terminal' ? TerminalSquare : MessagesSquare
              return (
                <button
                  key={session.id}
                  type="button"
                  data-tower-session={session.id}
                  onClick={() => onOpenSession(session.id)}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Icon
                    aria-hidden="true"
                    className="mt-0.5 size-3.5 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-xs font-medium text-foreground">
                      {session.title}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-2xs text-muted-foreground">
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

      {/* Commander coordination board (only for commander when real board exists) */}
      {member.isCommander && commanderBoard && (
        <CommanderBoardCard
          board={commanderBoard}
          locale={locale}
          memberNameById={memberNameById}
          onSelectMember={onSelectMember}
        />
      )}

      {/* Recent tasks (omitted when empty) */}
      {member.recentTasks.length > 0 && (
        <section className="tower-section-card overflow-hidden rounded-xl">
          <div className="tower-section-header flex items-center justify-between px-3.5 py-2 text-xs font-semibold">
            <span>{t('tower.details.recentTasks', 'Recent tasks')}</span>
            <span className="tabular-nums">{member.recentTasks.length}</span>
          </div>
          <ul className="space-y-1 p-2">
            {member.recentTasks.map((task) => (
              <li key={task.id} className="flex items-start gap-2 rounded-md px-1.5 py-1.5 text-xs">
                <TowerStatusGlyph status={task.state} compact />
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium text-foreground">
                    {task.title}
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
