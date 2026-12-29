import type { AgentDotState } from '../../../../../shared/agent-dot-state'
import type { BotActivityRead } from '../../../../../shared/bots/bot-activity-schema'
import type { BotWorkerRow } from '../../../../../shared/bots/bot-activity-model'
import {
  botItemAssignee,
  isOpenBotItemStatus,
  type BotItem
} from '../../../../../shared/bots/bot-items'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type { TowerCommanderBoard, TowerTaskRecord, TowerTaskState } from '../tower-view-contract'

export type TowerTaskOwners = {
  /** The member whose bot is `botId` on the commander's host. */
  botMember: (botId: string) => string | null
  /** The member whose bot's home is this workspace, on the host the worker reports from. */
  workspaceMember: (hostId: string | null, worktreeId: string) => string | null
}

/** A worker row's dot as a task state; idle names no state, so such a row is no task. */
function workerState(dot: AgentDotState): TowerTaskState | null {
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
  const state = workerState(row.dot)
  if (!state) {
    return null
  }
  const worktreeId = row.workspaceId ?? row.worker?.worktreeId ?? null
  const effectiveHost = row.hostId ?? hostId ?? ''
  return {
    id: `worker:${row.dispatchId}`,
    title: row.title,
    state,
    at: row.at,
    assigneeMemberId: worktreeId ? owners.workspaceMember(row.hostId ?? hostId, worktreeId) : null,
    assigneeLabel: row.worker?.agent ?? null,
    source: 'worker',
    dispatchKey: JSON.stringify([effectiveHost, row.dispatchId])
  }
}

export function itemTaskRecord(item: BotItem, owners: TowerTaskOwners): TowerTaskRecord | null {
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
    source: 'bot-item'
  }
}

const newestFirst = (a: TowerTaskRecord, b: TowerTaskRecord): number => (b.at ?? 0) - (a.at ?? 0)

function compact(records: readonly (TowerTaskRecord | null)[]): TowerTaskRecord[] {
  return records.filter((r): r is TowerTaskRecord => r !== null).sort(newestFirst)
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
  const workers = activity ? activity.workers : null
  const settled = activity
    ? activity.completed.filter((row): row is BotWorkerRow => row.kind === 'worker')
    : null
  const asTasks = (rows: readonly BotWorkerRow[]): TowerTaskRecord[] =>
    compact(rows.map((row) => workerTaskRecord(row, commanderHostId, owners)))
  const settledTasks = settled ? asTasks(settled) : null
  return {
    coordinating: items
      ? compact(
          items.map((item) =>
            isOpenBotItemStatus(item.status) ? itemTaskRecord(item, owners) : null
          )
        )
      : null,
    subtasks: workers ? asTasks(workers) : null,
    completed: settledTasks
      ? [
          ...settledTasks.filter((t) => t.state === 'completed'),
          ...compact(
            (items ?? []).map((item) =>
              item.status === 'done' ? itemTaskRecord(item, owners) : null
            )
          )
        ].sort(newestFirst)
      : null,
    failed: settledTasks ? settledTasks.filter((t) => t.state === 'failed') : null,
    dispatches:
      workers && settledTasks
        ? (() => {
            const byKey = new Map<string, TowerTaskRecord>()
            // Settled persisted DB rows take precedence over live rows for the same (hostId, dispatchId).
            for (const task of [...settledTasks, ...asTasks(workers)]) {
              const key = task.dispatchKey ?? task.id
              if (!byKey.has(key)) {
                byKey.set(key, task)
              }
            }
            return [...byKey.values()].sort(newestFirst)
          })()
        : null,
    events: inputs.events
  }
}
