import type { BotMascotId } from '../../../../../shared/bot-avatar'
import type { Bot } from '../../../../../shared/bot-types'
import { wornBotOutfit } from '../../../../../shared/bots/bot-avatar-outfit'
import type { BotOthersWorkScope } from '../../../../../shared/bots/bot-others-work'
import type {
  TowerFloorPlan,
  TowerMemberRecord,
  TowerSeatIndex,
  TowerState
} from '../../../../../shared/tower/tower-state-contract'
import {
  canonicalExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { towerBotKey } from './tower-keys'
import type { TowerStatus } from '../../../../../shared/tower/tower-status-contract'
import type {
  TowerAvatarSubject,
  TowerMemberView,
  TowerTaskRecord,
  TowerTaskState
} from '../tower-view-contract'
import type { TowerItemFacts } from './tower-item-facts'
import type { TowerSessionRow } from './tower-sessions'
import { TOWER_IN_PROGRESS_STATUSES, towerMemberStatus } from './tower-status'

export type TowerMemberDeps = {
  hostOffline: (hostId: string) => boolean
  /** Null for this computer. */
  hostLabel: (hostId: string) => string | null
  /** botRefKey to the bot's SOUL.md specialty. */
  specialties: ReadonlyMap<string, string>
  templateTitle: (templateId: string | undefined) => string | null
  agentLabel: (agent: string) => string
  formatEmployeeNo: (n: number) => string
  personMascotId: (input: {
    avatar: string | null
    generatedOverMascot?: string | null
    memberId: string
  }) => BotMascotId
  /** What the bot's own items say, by botRefKey; null while unread. */
  itemFacts: (botKey: string) => TowerItemFacts | null
  /** Work belonging to someone else on a shared bot, excluded from status/counts while staying in lists. */
  othersWorkScope?: (botKey: string) => BotOthersWorkScope | undefined
  /** Records a source beyond the sessions supplies (commander dispatches). */
  extraTasks: (memberId: string) => readonly TowerTaskRecord[]
}

export type TowerMemberInputs = {
  state: TowerState
  plan: TowerFloorPlan
  /** botRefKey to the bot as its host listed it. */
  botsByRef: ReadonlyMap<string, Bot>
  /** memberId to the sessions it holds, from assignTowerSessions. */
  ownedRows: ReadonlyMap<string, readonly TowerSessionRow[]>
  deps: TowerMemberDeps
}

function taskStateOf(status: TowerStatus): TowerTaskState | null {
  switch (status) {
    case 'running':
    case 'needs-input':
    case 'waiting':
    case 'completed':
    case 'failed':
    case 'cancelled':
      return status
    case 'idle':
    case 'offline':
    case 'reviewing':
    case 'thinking':
      return null
  }
}

const FINISHED_TASK_STATES: readonly TowerTaskState[] = ['completed', 'failed', 'cancelled']

const isSeatIndex = (seat: number): seat is TowerSeatIndex => seat >= 0 && seat <= 4

function settledSessionDispatchState(
  dispatchStatus: string | null | undefined
): 'completed' | 'failed' | null {
  if (dispatchStatus === 'completed') {
    return 'completed'
  }
  if (dispatchStatus === 'failed' || dispatchStatus === 'circuit_broken') {
    return 'failed'
  }
  return null
}

function sessionTasks(memberId: string, rows: readonly TowerSessionRow[]): TowerTaskRecord[] {
  return rows.flatMap((row): TowerTaskRecord[] => {
    const settledDispatch = settledSessionDispatchState(row.dispatchStatus)
    const live = taskStateOf(row.view.status)
    // An idle session keeps a record only for a turn its card still reports as ended.
    const ended = row.view.status === 'idle' ? row.endedTurn : null
    const state = settledDispatch ?? live ?? ended?.state
    const title = row.task ?? ''
    const dispatchId = row.dispatchId?.trim() || ''
    const dispatchKey = dispatchId ? JSON.stringify([row.hostId, dispatchId]) : undefined
    return state && title
      ? [
          {
            id: `session:${row.view.id}`,
            title,
            state,
            // An ended turn keeps its finish time; a status clock moves when the owner looks.
            at:
              (FINISHED_TASK_STATES.includes(state) ? row.finishedAt : null) ?? row.view.updatedAt,
            assigneeMemberId: memberId,
            assigneeLabel: null,
            source: 'session',
            ...(settledDispatch ? { persisted: true } : {}),
            ...(row.hostId ? { hostId: row.hostId } : {}),
            ...(dispatchKey ? { dispatchKey } : {})
          }
        ]
      : []
  })
}

function taskPriority(task: TowerTaskRecord): number {
  const isFinished = FINISHED_TASK_STATES.includes(task.state)
  const isFailure = task.state === 'failed' || task.state === 'cancelled'
  const workerBonus = task.source === 'worker' ? 1 : 0
  if (task.persisted === true) {
    // Verified persisted DB dispatch state strictly outranks ephemeral live/session status.
    return (isFinished ? (isFailure ? 14 : 12) : 10) + workerBonus
  }
  if (isFailure) {
    // Explicit turn failure/cancellation strictly outranks derived-from-done completion.
    return 8 + workerBonus
  }
  if (isFinished) {
    return 6 + workerBonus
  }
  const activeRank = task.state === 'needs-input' ? 4 : task.state === 'waiting' ? 2 : 0
  return activeRank + workerBonus
}

export function mergeTowerTasks(...lists: (readonly TowerTaskRecord[])[]): TowerTaskRecord[] {
  const byKey = new Map<string, TowerTaskRecord>()
  for (const task of lists.flat()) {
    const key = task.dispatchKey ?? (task.hostId ? `${task.hostId}:${task.id}` : task.id)
    const existing = byKey.get(key)
    if (!existing || taskPriority(task) > taskPriority(existing)) {
      byKey.set(key, task)
    }
  }
  return [...byKey.values()].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
}

function isOthersSessionRow(
  row: TowerSessionRow,
  scope: BotOthersWorkScope,
  botHostId: ExecutionHostId
): boolean {
  if (row.view.kind === 'chat' && scope.hasChat(row.entityId)) {
    return true
  }
  if (row.paneKey !== null && scope.hasPane(row.paneKey)) {
    return true
  }
  if (row.dispatchId && scope.hasDispatch(row.dispatchId)) {
    return true
  }
  if (row.view.origin === 'worker') {
    const rowHost = canonicalExecutionHostId(row.hostId) ?? undefined
    if (scope.hasWorkspace(row.worktreeId, rowHost, botHostId)) {
      return true
    }
  }
  return false
}

const avatarHost = (hostId: string): ExecutionHostId =>
  canonicalExecutionHostId(hostId) ?? LOCAL_EXECUTION_HOST_ID

function avatarOf(member: TowerMemberRecord, bot: Bot | undefined): TowerAvatarSubject {
  const { source } = member
  if (source.kind === 'bot') {
    return bot
      ? bot
      : {
          id: source.botId,
          name: member.lastKnownName,
          avatar: null,
          avatarColor: null,
          avatarOutfit: null,
          hostId: avatarHost(source.hostId)
        }
  }
  return {
    id: member.memberId,
    name: member.profile?.name ?? member.lastKnownName,
    avatar: member.profile?.avatar ?? null,
    avatarColor: member.profile?.avatarColor ?? null,
    avatarOutfit: member.profile?.avatarOutfit ?? null,
    hostId: avatarHost(source.hostId)
  }
}

export function buildTowerMemberView(
  member: TowerMemberRecord,
  placement: { floor: number; seat: TowerSeatIndex | null; isCommander: boolean },
  inputs: TowerMemberInputs
): TowerMemberView {
  const { deps } = inputs
  const { source } = member
  const bot =
    source.kind === 'bot'
      ? inputs.botsByRef.get(towerBotKey(source.hostId, source.botId))
      : undefined
  const rows = inputs.ownedRows.get(member.memberId) ?? []
  const refKey = source.kind === 'bot' ? towerBotKey(source.hostId, source.botId) : null
  const avatar = avatarOf(member, bot)
  const sessions = rows.map((row) => row.view)
  const othersScope = refKey ? deps.othersWorkScope?.(refKey) : undefined
  const statusRows = othersScope
    ? rows.filter((row) => !isOthersSessionRow(row, othersScope, avatarHost(source.hostId)))
    : rows
  const items = refKey ? deps.itemFacts(refKey) : null
  const statuses = statusRows.map((row) => row.view.status)
  const itemWaitingShows = (items?.waiting ?? false) && !statuses.includes('running')
  // A request that has ended is a recent task, never the current one.
  const current = statusRows.find(
    (row) => row.task && TOWER_IN_PROGRESS_STATUSES.includes(row.view.status)
  )
  const withUpdate = Math.max(0, ...statusRows.map((row) => row.view.updatedAt ?? 0))
  const agent = bot?.agent ?? (source.kind === 'session' ? source.agent : null)
  return {
    memberId: member.memberId,
    employeeNo: deps.formatEmployeeNo(member.employeeNo),
    isCommander: placement.isCommander,
    source,
    name: bot?.name ?? member.profile?.name ?? member.lastKnownName,
    role: member.roleOverride ?? deps.templateTitle(bot?.templateId),
    specialty: refKey ? (deps.specialties.get(refKey) ?? null) : null,
    agent,
    agentLabel: agent ? deps.agentLabel(agent) : null,
    // The live session's model, else the one picked for the bot.
    model: sessions.find((s) => s.model)?.model ?? bot?.launch?.model ?? null,
    hostLabel: deps.hostLabel(source.hostId),
    floor: placement.floor,
    seat: placement.seat,
    avatar,
    person: {
      mascotId: deps.personMascotId({
        avatar: avatar.avatar,
        generatedOverMascot: bot?.generatedOverMascot ?? null,
        memberId: member.memberId
      }),
      outfit: wornBotOutfit(avatar.avatarOutfit)
    },
    status: towerMemberStatus({
      hostOffline: deps.hostOffline(source.hostId),
      sessionStatuses: statuses,
      botItemWaiting: items?.waiting ?? false,
      botItemNeedsYou: items?.needsYou ?? false
    }),
    paused: bot?.paused ?? false,
    // The item the status waits on names the work when no session is in progress.
    task:
      current?.task ??
      (items?.needsYou
        ? items.needsYouTitle
        : itemWaitingShows
          ? (items?.waitingTitle ?? null)
          : null),
    // A question already on a session wins over the item's.
    pendingQuestion:
      statusRows.find((row) => row.view.pendingQuestion)?.view.pendingQuestion ??
      (items?.needsYou ? items.question : null),
    waitingOn: itemWaitingShows ? (items?.waitingOn ?? null) : null,
    workspace: sessions[0]?.workspace ?? null,
    updatedAt: withUpdate || null,
    sessions,
    recentTasks: mergeTowerTasks(
      sessionTasks(member.memberId, statusRows),
      deps.extraTasks(member.memberId)
    )
  }
}

/** Active members seated in the plan, commander first, then by floor and seat. */
export function buildTowerMemberViews(inputs: TowerMemberInputs): TowerMemberView[] {
  const { state, plan } = inputs
  const byId = new Map(state.members.map((member) => [member.memberId, member]))
  const views: TowerMemberView[] = []
  const commander = state.commanderMemberId ? byId.get(state.commanderMemberId) : undefined
  if (commander?.presence === 'active') {
    views.push(
      buildTowerMemberView(
        commander,
        { floor: plan.commanderFloor, seat: null, isCommander: true },
        inputs
      )
    )
  }
  for (const floor of plan.floors) {
    floor.seats.forEach((memberId, seat) => {
      const member = memberId ? byId.get(memberId) : undefined
      if (member && isSeatIndex(seat) && member.memberId !== commander?.memberId) {
        views.push(
          buildTowerMemberView(member, { floor: floor.floor, seat, isCommander: false }, inputs)
        )
      }
    })
  }
  return views
}
