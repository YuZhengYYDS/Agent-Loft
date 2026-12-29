import type { AgentDotState } from '../../../../../shared/agent-dot-state'
import type { BotActivityRead } from '../../../../../shared/bots/bot-activity-schema'
import type { BotWorkerRow } from '../../../../../shared/bots/bot-activity-model'
import {
  botItemAssignee,
  isOpenBotItemStatus,
  type BotItem
} from '../../../../../shared/bots/bot-items'
import {
  canonicalExecutionHostId,
  parseExecutionHostId,
  toRuntimeExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type { TowerCommanderBoard, TowerTaskRecord, TowerTaskState } from '../tower-view-contract'

export type TowerTaskOwners = {
  /** The member whose bot is `botId` on the commander's host. */
  botMember: (botId: string) => string | null
  /** The member whose bot's home is this workspace, on the host the worker reports from. */
  workspaceMember: (hostId: string | null, worktreeId: string) => string | null
}

const FINISHED_TASK_STATES: readonly TowerTaskState[] = ['completed', 'failed', 'cancelled']

/** Stable host-qualified React render key so cross-host tasks sharing an ID never collide. */
export function towerTaskRenderKey(
  task: Pick<TowerTaskRecord, 'id' | 'hostId' | 'dispatchKey'>
): string {
  return task.dispatchKey ?? (task.hostId ? `${task.hostId}:${task.id}` : task.id)
}

function workerDotState(dot: AgentDotState): TowerTaskState | null {
  switch (dot) {
    case 'working':
    case 'monitoring':
      return 'running'
    case 'blocked':
    case 'waiting':
    case 'permission':
      return 'needs-input'
    case 'unverifiable':
    case 'unconfirmed':
      // The turn ended or went quiet with no proven outcome.
      return 'waiting'
    case 'failed':
      return 'failed'
    case 'interrupted':
      return 'cancelled'
    case 'done':
      return 'completed'
    case 'idle':
      return null
  }
}

function settledDispatchState(
  dispatchStatus: BotWorkerRow['dispatchStatus']
): 'completed' | 'failed' | null {
  if (dispatchStatus === 'completed') {
    return 'completed'
  }
  if (dispatchStatus === 'failed' || dispatchStatus === 'circuit_broken') {
    return 'failed'
  }
  return null
}

function hasAuthoritativePersistedState(row: BotWorkerRow): boolean {
  if (settledDispatchState(row.dispatchStatus) !== null) {
    return true
  }
  const state = row.worker?.state
  if (!state) {
    return false
  }
  return state !== 'working' || row.worker?.settledAt == null
}

/** Trust the persisted dispatch lifecycle over a finished chat turn so open working dispatches stay active. */
function workerState(row: BotWorkerRow): TowerTaskState | null {
  const persisted = row.worker
  if (persisted?.state) {
    if (persisted.state === 'completed') {
      return 'completed'
    }
    if (persisted.state === 'failed') {
      return 'failed'
    }
    if (persisted.state === 'stopped') {
      return 'cancelled'
    }
    if (persisted.state === 'unverifiable') {
      return 'waiting'
    }
    if (persisted.state === 'working' && persisted.settledAt == null) {
      switch (row.dot) {
        case 'blocked':
        case 'waiting':
        case 'permission':
          return 'needs-input'
        case 'unverifiable':
        case 'unconfirmed':
          return 'waiting'
        case 'working':
        case 'monitoring':
        case 'done':
        case 'idle':
        case 'failed':
        case 'interrupted':
          return 'running'
      }
    }
  }
  const settledDispatch = settledDispatchState(row.dispatchStatus)
  if (settledDispatch) {
    return settledDispatch
  }
  return workerDotState(row.dot)
}

function workerExecutionHostId(row: BotWorkerRow, creatorHostId: string | null): string | null {
  if (row.hostId) {
    return canonicalExecutionHostId(row.hostId) ?? row.hostId
  }
  const remoteEnv = row.worker?.hostEnvironmentId?.trim()
  if (remoteEnv) {
    const parsed = parseExecutionHostId(remoteEnv)
    return parsed?.kind === 'runtime'
      ? toRuntimeExecutionHostId(parsed.environmentId)
      : toRuntimeExecutionHostId(remoteEnv)
  }
  // Remote execution with unknown hostEnvironmentId must never fall back to creatorHostId or 'local'.
  if (row.worker?.host === 'remote') {
    return null
  }
  const creator = creatorHostId?.trim()
  return creator ? (canonicalExecutionHostId(creator) ?? creator) : null
}

function itemState(item: BotItem): TowerTaskState | null {
  switch (item.status) {
    case 'working':
      return 'running'
    case 'waiting':
      return 'waiting'
    case 'needs_you':
      return 'needs-input'
    case 'done':
      return 'completed'
    // Planned has no state of its own here, and a canceled item is no outcome of the office.
    case 'planned':
    case 'canceled':
      return null
  }
}

export function workerTaskRecord(
  row: BotWorkerRow,
  hostId: string | null,
  owners: TowerTaskOwners
): TowerTaskRecord | null {
  const state = workerState(row)
  if (!state) {
    return null
  }
  const worktreeId = row.workspaceId ?? row.worker?.worktreeId ?? null
  const executionHost = workerExecutionHostId(row, hostId)
  const dispatchId = row.dispatchId.trim()
  const hostKey =
    executionHost ??
    (row.worker?.host === 'remote' ? `${hostId?.trim() || 'unknown'}:remote` : (hostId ?? ''))
  const persisted = hasAuthoritativePersistedState(row)
  return {
    id: dispatchId ? `worker:${dispatchId}` : row.key,
    title: row.title,
    state,
    at: row.at,
    assigneeMemberId:
      worktreeId && executionHost ? owners.workspaceMember(executionHost, worktreeId) : null,
    assigneeLabel: row.worker?.agent ?? null,
    source: 'worker',
    ...(persisted ? { persisted: true } : {}),
    ...(hostKey ? { hostId: hostKey } : {}),
    ...(dispatchId ? { dispatchKey: JSON.stringify([hostKey, dispatchId]) } : {})
  }
}

export function itemTaskRecord(
  item: BotItem,
  owners: TowerTaskOwners,
  hostId?: string
): TowerTaskRecord | null {
  const state = itemState(item)
  if (!state) {
    return null
  }
  const assignee = botItemAssignee(item)
  return {
    id: `item:${item.uid}`,
    title: item.title,
    state,
    at: item.lastActivityAt,
    assigneeMemberId: assignee.kind === 'bot' ? owners.botMember(assignee.botId) : null,
    assigneeLabel: assignee.kind === 'bot' ? assignee.name : null,
    source: 'bot-item',
    ...(hostId ? { hostId } : {})
  }
}

const newestFirst = (a: TowerTaskRecord, b: TowerTaskRecord): number => (b.at ?? 0) - (a.at ?? 0)

function compact(records: readonly (TowerTaskRecord | null)[]): TowerTaskRecord[] {
  return records.filter((r): r is TowerTaskRecord => r !== null).sort(newestFirst)
}

type RankedWorkerTask = {
  task: TowerTaskRecord
  priority: number
}

function workerMergePriority(
  row: BotWorkerRow,
  task: TowerTaskRecord,
  fromSettled: boolean
): number {
  const isFinished = FINISHED_TASK_STATES.includes(task.state)
  const isFailure = task.state === 'failed' || task.state === 'cancelled'
  const persisted = hasAuthoritativePersistedState(row) ? 16 : 0
  const finished = isFinished ? (isFailure ? 8 : 4) : 0
  const settledList = fromSettled ? 2 : 0
  return persisted + finished + settledList
}

function mergeWorkerTasks(
  activeRows: readonly BotWorkerRow[],
  settledRows: readonly BotWorkerRow[],
  commanderHostId: string,
  owners: TowerTaskOwners
): TowerTaskRecord[] {
  const byKey = new Map<string, RankedWorkerTask>()
  const add = (row: BotWorkerRow, fromSettled: boolean): void => {
    const task = workerTaskRecord(row, commanderHostId, owners)
    if (!task) {
      return
    }
    const key = task.dispatchKey ?? towerTaskRenderKey(task)
    const priority = workerMergePriority(row, task, fromSettled)
    const existing = byKey.get(key)
    if (!existing || priority > existing.priority) {
      byKey.set(key, { task, priority })
    }
  }
  for (const row of settledRows) {
    add(row, true)
  }
  for (const row of activeRows) {
    add(row, false)
  }
  return [...byKey.values()].map((entry) => entry.task).sort(newestFirst)
}

export type TowerBoardInputs = {
  commanderHostId: string
  /** bots.activity for the commander; null until read. */
  activity: BotActivityRead | null
  /** bots.items.list for the commander (open items); null until read. */
  items: readonly BotItem[] | null
  owners: TowerTaskOwners
  events: readonly TowerCollabEvent[]
}

/** Each list comes from one real read, so a read that has not landed leaves it null and an empty answer is []. */
export function buildCommanderBoard(inputs: TowerBoardInputs): TowerCommanderBoard {
  const { activity, items, owners, commanderHostId } = inputs
  const mergedWorkers = activity
    ? mergeWorkerTasks(
        activity.workers,
        activity.completed.filter((row): row is BotWorkerRow => row.kind === 'worker'),
        commanderHostId,
        owners
      )
    : null
  return {
    coordinating: items
      ? compact(
          items.map((item) =>
            isOpenBotItemStatus(item.status) ? itemTaskRecord(item, owners, commanderHostId) : null
          )
        )
      : null,
    subtasks: mergedWorkers
      ? mergedWorkers.filter((t) => !FINISHED_TASK_STATES.includes(t.state))
      : null,
    completed: mergedWorkers
      ? [
          ...mergedWorkers.filter((t) => t.state === 'completed'),
          ...compact(
            (items ?? []).map((item) =>
              item.status === 'done' ? itemTaskRecord(item, owners, commanderHostId) : null
            )
          )
        ].sort(newestFirst)
      : null,
    failed: mergedWorkers ? mergedWorkers.filter((t) => t.state === 'failed') : null,
    dispatches: mergedWorkers,
    events: inputs.events
  }
}
