import { memo } from 'react'
import { ArrowRight } from 'lucide-react'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import { TOWER_WORKING_STATUSES } from '../../../../../shared/tower/tower-status-contract'
import type {
  TowerCommanderBoard as TowerCommanderBoardData,
  TowerMemberView,
  TowerTaskRecord
} from '../tower-view-contract'
import { TowerStatusGlyph } from './TowerBrandIcon'
import { towerTaskRenderKey } from '../data/tower-tasks'
import { mergeCollabEventFeed } from './tower-collab-runner'
import { formatTowerTaskTitle, towerTaskStateLabel } from './tower-presentation'

export type TowerCommanderBoardProps = {
  board: TowerCommanderBoardData
  members: readonly TowerMemberView[]
  memberNameById: ReadonlyMap<string, string>
  liveEvents: readonly TowerCollabEvent[]
  boardRef?: React.RefObject<HTMLElement | null>
  onSelectMember: (memberId: string) => void
}

function collabKindLabel(kind: TowerCollabEvent['kind'], t: Translate): string {
  switch (kind) {
    case 'dispatch':
      return t('tower.collab.dispatch', 'Dispatched')
    case 'accept':
      return t('tower.collab.accept', 'Accepted')
    case 'result':
      return t('tower.collab.result', 'Submitted result')
    case 'help-request':
      return t('tower.collab.helpRequest', 'Requested help')
    case 'handoff':
      return t('tower.collab.handoff', 'Handed off')
    case 'team-complete':
      return t('tower.collab.teamComplete', 'Team milestone complete')
  }
}

function MemberChipSection({
  title,
  members,
  emptyLabel,
  onSelectMember
}: {
  title: string
  members: readonly TowerMemberView[]
  emptyLabel: string
  onSelectMember: (memberId: string) => void
}): React.JSX.Element {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-2xs font-semibold tracking-wide text-muted-foreground uppercase">
        <span>{title}</span>
        <span className="tabular-nums">{members.length}</span>
      </div>
      {members.length === 0 ? (
        <p className="text-xs text-muted-foreground">{emptyLabel}</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {members.map((member) => (
            <button
              key={member.memberId}
              type="button"
              onClick={() => onSelectMember(member.memberId)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <TowerStatusGlyph status={member.status} compact />
              <span className="truncate">{member.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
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
                    {formatTowerTaskTitle(task.title, t)}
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
              <li key={towerTaskRenderKey(task)}>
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

export const TowerCommanderBoard = memo(function TowerCommanderBoard({
  board,
  members,
  memberNameById,
  liveEvents,
  boardRef,
  onSelectMember
}: TowerCommanderBoardProps): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()

  const workingMembers = members.filter((member) => TOWER_WORKING_STATUSES.includes(member.status))
  const needsInputMembers = members.filter((member) => member.status === 'needs-input')
  const events = mergeCollabEventFeed(board.events, liveEvents)

  return (
    <section
      ref={boardRef}
      tabIndex={-1}
      data-tower-commander-board=""
      aria-label={t('tower.board.title', 'Team coordination')}
      className="tower-section-card overflow-hidden rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="tower-section-header px-3.5 py-2 text-xs font-semibold">
        {t('tower.board.title', 'Team coordination')}
      </div>
      <div className="space-y-2.5 px-3.5 py-2.5">
        <MemberChipSection
          title={t('tower.board.workingMembers', 'Working members')}
          members={workingMembers}
          emptyLabel={t('tower.board.emptyWorkingMembers', 'No members currently working')}
          onSelectMember={onSelectMember}
        />

        <MemberChipSection
          title={t('tower.board.needsInputMembers', 'Waiting for response')}
          members={needsInputMembers}
          emptyLabel={t('tower.board.emptyNeedsInputMembers', 'No members waiting for input')}
          onSelectMember={onSelectMember}
        />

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

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-2xs font-semibold tracking-wide text-muted-foreground uppercase">
            <span>{t('tower.board.events', 'Collaboration events')}</span>
            <span className="tabular-nums">{events.length}</span>
          </div>
          {events.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t('tower.board.emptyEvents', 'No collaboration events recorded yet')}
            </p>
          ) : (
            <ul className="space-y-1.5">
              {events.map((event) => {
                const fromName = event.fromMemberId
                  ? (memberNameById.get(event.fromMemberId) ?? event.fromMemberId)
                  : null
                const toName = event.toMemberId
                  ? (memberNameById.get(event.toMemberId) ?? event.toMemberId)
                  : null
                const targetId = event.toMemberId ?? event.fromMemberId
                return (
                  <li
                    key={event.id}
                    className="rounded-md border border-border/70 bg-background/60 px-2.5 py-1.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-1 font-medium text-foreground">
                      <span>{collabKindLabel(event.kind, t)}</span>
                      {fromName && (
                        <span className="text-muted-foreground">
                          · {fromName}
                          {toName ? (
                            <>
                              <ArrowRight
                                aria-hidden="true"
                                className="mx-0.5 inline size-3 align-text-bottom"
                              />
                              {toName}
                            </>
                          ) : null}
                        </span>
                      )}
                    </div>
                    {event.title && (
                      <p className="mt-0.5 break-words text-xs text-foreground">{event.title}</p>
                    )}
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-2xs text-muted-foreground">
                      <span>{formatUiShortTimeAgo(event.at, locale)}</span>
                      {targetId && memberNameById.has(targetId) && (
                        <button
                          type="button"
                          onClick={() => onSelectMember(targetId)}
                          className="font-medium text-foreground underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          {t('tower.board.locateMember', 'Locate')}
                        </button>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
})
