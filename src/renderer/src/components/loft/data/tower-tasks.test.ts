import { describe, expect, it } from 'vitest'
import type { BotActivityRead } from '../../../../../shared/bots/bot-activity-schema'
import type { BotWorkerRow } from '../../../../../shared/bots/bot-activity-model'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import { buildCommanderBoard, type TowerTaskOwners } from './tower-tasks'

const owners: TowerTaskOwners = {
  botMember: (botId) => (botId === 'bot-ada' ? 'member-ada' : null),
  workspaceMember: (_host, worktreeId) => (worktreeId === 'wt-ben' ? 'member-ben' : null)
}

function worker(
  dispatchId: string,
  dot: BotWorkerRow['dot'],
  worktreeId: string,
  at: number
): BotWorkerRow {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the board reads only these fields.
  return {
    kind: 'worker',
    key: `worker:${dispatchId}`,
    dispatchId,
    title: `Task ${dispatchId}`,
    dot,
    workspaceId: worktreeId,
    at,
    worker: { agent: 'codex', worktreeId }
  } as BotWorkerRow
}

function activity(workers: BotWorkerRow[], completed: BotWorkerRow[]): BotActivityRead {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the board reads only workers and completed.
  return { workers, completed, inProgress: [], automations: [], waits: [] } as BotActivityRead
}

function item(uid: string, status: BotItem['status'], assignee?: BotItem['assignee']): BotItem {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the board reads only these fields.
  return {
    uid,
    title: `Item ${uid}`,
    status,
    owner: { botId: 'bot-fable', name: 'Fable' },
    lastActivityAt: 50,
    assignee
  } as BotItem
}

describe('buildCommanderBoard', () => {
  it('leaves a list null while its source has not been read', () => {
    const board = buildCommanderBoard({
      commanderHostId: 'local',
      activity: null,
      items: null,
      owners,
      events: []
    })
    expect(board).toEqual({
      coordinating: null,
      subtasks: null,
      completed: null,
      failed: null,
      dispatches: null,
      events: []
    })
  })

  it('gives an empty list when the source says there is none', () => {
    const board = buildCommanderBoard({
      commanderHostId: 'local',
      activity: activity([], []),
      items: [],
      owners,
      events: []
    })
    expect(board).toMatchObject({
      coordinating: [],
      subtasks: [],
      completed: [],
      failed: [],
      dispatches: []
    })
  })

  it('fills the assignee only when the worker or item owner is a member', () => {
    const board = buildCommanderBoard({
      commanderHostId: 'local',
      activity: activity(
        [worker('d1', 'working', 'wt-ben', 30), worker('d2', 'working', 'wt-elsewhere', 20)],
        [worker('d3', 'done', 'wt-ben', 10), worker('d4', 'failed', 'wt-ben', 40)]
      ),
      items: [
        item('i1', 'working', { kind: 'bot', botId: 'bot-ada', name: 'Ada' }),
        item('i2', 'needs_you', { kind: 'owner' }),
        item('i3', 'planned')
      ],
      owners,
      events: []
    })
    expect(
      board.subtasks?.map((t) => [t.id, t.state, t.assigneeMemberId, t.assigneeLabel])
    ).toEqual([
      ['worker:d1', 'running', 'member-ben', 'codex'],
      ['worker:d2', 'running', null, 'codex']
    ])
    expect(board.coordinating?.map((t) => [t.id, t.state, t.assigneeMemberId])).toEqual([
      ['item:i1', 'running', 'member-ada'],
      ['item:i2', 'needs-input', null]
    ])
    expect(board.completed?.map((t) => t.id)).toEqual(['worker:d3'])
    expect(board.failed?.map((t) => t.id)).toEqual(['worker:d4'])
    expect(board.dispatches?.map((t) => t.id)).toEqual([
      'worker:d4',
      'worker:d1',
      'worker:d2',
      'worker:d3'
    ])
  })
})
