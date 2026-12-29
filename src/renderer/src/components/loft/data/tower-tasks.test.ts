import { describe, expect, it } from 'vitest'
import type { BotActivityRead } from '../../../../../shared/bots/bot-activity-schema'
import { buildBotActivity, type BotWorkerRow } from '../../../../../shared/bots/bot-activity-model'
import type { Bot } from '../../../../../shared/bot-types'
import { handedAgentRows } from '../../../../../shared/bots/bot-activity-handed-agents'
import { recordedWorkerRow } from '../../../../../shared/bots/bot-activity-recorded-workers'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import type { OrchestrationSessionWorker } from '../../../../../shared/orchestration-session-workers'
import { mergeTowerTasks } from './tower-members'
import {
  buildCommanderBoard,
  towerTaskRenderKey,
  workerTaskRecord,
  type TowerTaskOwners
} from './tower-tasks'

const owners: TowerTaskOwners = {
  botMember: (botId) => (botId === 'bot-ada' ? 'member-ada' : null),
  workspaceMember: (host, worktreeId) =>
    worktreeId === 'wt-ben' && host === 'local'
      ? 'member-ben'
      : worktreeId === 'wt-ben' && host === 'runtime:env-remote'
        ? 'member-ben-remote'
        : null
}

function worker(
  dispatchId: string,
  dot: BotWorkerRow['dot'],
  worktreeId: string,
  at: number,
  overrides: Partial<BotWorkerRow> = {}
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
    worker: { agent: 'codex', worktreeId },
    ...overrides
  } as BotWorkerRow
}

function persistedWorker(
  overrides: Partial<OrchestrationSessionWorker> = {}
): OrchestrationSessionWorker {
  return {
    dispatchId: 'd_persisted',
    taskId: 't_persisted',
    runId: 'r_persisted',
    title: 'Persisted worker',
    agent: 'codex',
    state: 'working',
    activity: 'done',
    pendingQuestion: false,
    liveness: 'live',
    host: 'local',
    worktreeId: 'wt-ben',
    address: 'structworker_1',
    paneKey: null,
    chatSessionId: 'chat-1',
    startedAt: 100,
    settledAt: null,
    ...overrides
  }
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

  it('preserves remote worker.hostEnvironmentId separately from commander host and never attributes remote execution to a local resident sharing the same workspace', () => {
    const remoteKnown = recordedWorkerRow(
      persistedWorker({
        dispatchId: 'd_remote_known',
        host: 'remote',
        hostEnvironmentId: 'env-remote',
        worktreeId: 'wt-ben',
        activity: 'working'
      }),
      { kind: 'chat' },
      null
    )
    expect(remoteKnown.hostId).toBe('runtime:env-remote')

    const remoteUnknown = recordedWorkerRow(
      persistedWorker({
        dispatchId: 'd_remote_unknown',
        host: 'remote',
        hostEnvironmentId: undefined,
        worktreeId: 'wt-ben',
        activity: 'working'
      }),
      { kind: 'chat' },
      null
    )

    const knownTask = workerTaskRecord(remoteKnown, 'local', owners)
    const unknownTask = workerTaskRecord(remoteUnknown, 'local', owners)
    // Remote execution with known env goes to remote resident, NEVER local member-ben.
    expect(knownTask?.assigneeMemberId).toBe('member-ben-remote')
    expect(knownTask?.hostId).toBe('runtime:env-remote')
    // Remote execution with unknown env must NEVER fall back to local member-ben.
    expect(unknownTask?.assigneeMemberId).toBeNull()
  })

  it('keeps a done session turn active when its persisted dispatch record is still working without settledAt', () => {
    const stillWorkingRow = recordedWorkerRow(
      persistedWorker({
        dispatchId: 'd_bg_wait',
        state: 'working',
        activity: 'done',
        backgroundWait: { since: 150, commands: ['pnpm test'] },
        settledAt: null
      }),
      { kind: 'chat' },
      null
    )
    // recordedWorkerRow marks dot='done' while its persisted dispatch is still working.
    expect(stillWorkingRow.dot).toBe('done')

    const board = buildCommanderBoard({
      commanderHostId: 'local',
      activity: activity([stillWorkingRow], []),
      items: [],
      owners,
      events: []
    })
    expect(board.subtasks?.map((t) => [t.id, t.state])).toEqual([['worker:d_bg_wait', 'running']])
    expect(board.completed).toEqual([])
  })

  it('keeps empty-dispatchId handed agents distinct, merges dispatches before splitting columns, and produces host-qualified React keys', () => {
    const handed = handedAgentRows([
      {
        paneKey: 'tab-1:leaf-1',
        entry: { state: 'working', prompt: 'Fix auth', stateStartedAt: 50 },
        worktreeId: 'repo::/wt-auth'
      },
      {
        paneKey: 'tab-2:leaf-2',
        entry: { state: 'working', prompt: 'Fix billing', stateStartedAt: 40 },
        worktreeId: 'repo::/wt-billing'
      }
    ])
    const board = buildCommanderBoard({
      commanderHostId: 'local',
      activity: activity(
        [
          ...handed,
          // Stale active row for d_both that is already settled in completed:
          worker('d_both', 'working', 'wt-ben', 60),
          // Cross-host workers sharing the same dispatchId:
          worker('d_cross', 'working', 'wt-ben', 30),
          worker('d_cross', 'working', 'wt-ben', 25, { hostId: 'runtime:env-remote' })
        ],
        [worker('d_both', 'done', 'wt-ben', 70)]
      ),
      items: [],
      owners,
      events: []
    })

    // Both empty-dispatchId handed agents survive without colliding or merging.
    expect(board.subtasks?.map((t) => t.title)).toEqual([
      'Fix auth',
      'Fix billing',
      'Task d_cross',
      'Task d_cross'
    ])
    // d_both merged BEFORE splitting: present ONLY in completed, NEVER in subtasks.
    expect(board.subtasks?.some((t) => t.id === 'worker:d_both')).toBe(false)
    expect(board.completed?.map((t) => t.id)).toEqual(['worker:d_both'])

    // Cross-host tasks sharing the same id ('worker:d_cross') have distinct host-qualified React keys.
    const crossTasks = board.subtasks?.filter((t) => t.id === 'worker:d_cross') ?? []
    expect(crossTasks).toHaveLength(2)
    const keys = crossTasks.map(towerTaskRenderKey)
    expect(new Set(keys).size).toBe(2)
    expect(keys.some((k) => k.includes('local'))).toBe(true)
    expect(keys.some((k) => k.includes('runtime:env-remote'))).toBe(true)
  })

  it('marks only rows backed by real persisted DB dispatch state as persisted and preserves settled failed nested dispatches', () => {
    const liveOnlyRunning = worker('d_nested', 'working', 'wt-ben', 200, { worker: null })
    const persistedFailed = recordedWorkerRow(
      persistedWorker({
        dispatchId: 'd_nested',
        state: 'failed',
        activity: 'done',
        settledAt: 150
      }),
      { kind: 'chat' },
      null
    )
    const persistedOpen = recordedWorkerRow(
      persistedWorker({
        dispatchId: 'd_open',
        state: 'working',
        activity: 'done',
        settledAt: null
      }),
      { kind: 'chat' },
      null
    )

    expect(workerTaskRecord(liveOnlyRunning, 'local', owners)?.persisted).toBeUndefined()
    expect(workerTaskRecord(persistedFailed, 'local', owners)?.persisted).toBe(true)
    expect(workerTaskRecord(persistedOpen, 'local', owners)?.persisted).toBe(true)

    const board = buildCommanderBoard({
      commanderHostId: 'local',
      activity: activity(
        [liveOnlyRunning, persistedOpen],
        [persistedFailed, worker('d_open', 'done', 'wt-ben', 250, { worker: null })]
      ),
      items: [],
      owners,
      events: []
    })
    expect(board.failed?.map((t) => t.id)).toEqual(['worker:d_nested'])
    expect(board.subtasks?.map((t) => [t.id, t.state])).toEqual([['worker:d_open', 'running']])
    expect(board.completed).toEqual([])
  })

  it('deterministically resolves a settled failed nested child dispatch over generic completed status in both input orders', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildBotActivity reads only these Bot fields.
    const commanderBot = { id: 'bot-cmd', name: 'Commander', hostId: 'local' } as Bot
    const built = buildBotActivity({
      bot: commanderBot,
      sessions: [
        { paneKey: 'structured-agent-session-home:leaf', sessionId: 'home', label: 'Home' }
      ],
      links: [],
      workers: [
        {
          paneKey: 'pane-parent',
          worktreeId: 'wt-parent',
          entry: { state: 'working', prompt: 'Parent', stateStartedAt: 100 },
          orchestration: {
            taskId: 't_parent',
            dispatchId: 'ctx_parent',
            dispatchStatus: 'dispatched',
            taskTitle: 'Parent dispatch',
            parentPaneKey: 'structured-agent-session-home:leaf'
          }
        },
        {
          paneKey: 'pane-nested-failed',
          worktreeId: 'wt-ben',
          // Generic chat session turn ended normally ('done'), while DB dispatch settled as 'failed'.
          entry: { state: 'done', prompt: 'Nested child', stateStartedAt: 150 },
          orchestration: {
            taskId: 't_nested_fail',
            dispatchId: 'ctx_nested_fail',
            dispatchStatus: 'failed',
            taskTitle: 'Nested child check',
            parentPaneKey: 'pane-parent'
          }
        }
      ],
      automations: [],
      runs: [],
      sessionStatus: () => null
    })

    const settledNestedFailed = built.completed.find(
      (row): row is BotWorkerRow => row.kind === 'worker' && row.dispatchId === 'ctx_nested_fail'
    )!
    expect(settledNestedFailed.worker).toBeNull()
    expect(settledNestedFailed.dispatchStatus).toBe('failed')
    expect(workerTaskRecord(settledNestedFailed, 'local', owners)).toMatchObject({
      id: 'worker:ctx_nested_fail',
      state: 'failed',
      persisted: true
    })

    const genericCompleted = worker('ctx_nested_fail', 'done', 'wt-ben', 200, { worker: null })
    const orderDoneThenFailed = buildCommanderBoard({
      commanderHostId: 'local',
      activity: activity([], [genericCompleted, settledNestedFailed]),
      items: [],
      owners,
      events: []
    })
    const orderFailedThenDone = buildCommanderBoard({
      commanderHostId: 'local',
      activity: activity([], [settledNestedFailed, genericCompleted]),
      items: [],
      owners,
      events: []
    })

    expect(orderDoneThenFailed.failed?.map((t) => t.id)).toEqual(['worker:ctx_nested_fail'])
    expect(orderDoneThenFailed.completed).toEqual([])
    expect(orderFailedThenDone.failed?.map((t) => t.id)).toEqual(['worker:ctx_nested_fail'])
    expect(orderFailedThenDone.completed).toEqual([])
  })

  it('preserves explicit turn failure and cancellation on unsettled nested dispatches over derived done completion in both orders', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildBotActivity reads only these Bot fields.
    const commanderBot = { id: 'bot-cmd', name: 'Commander', hostId: 'local' } as Bot
    const built = buildBotActivity({
      bot: commanderBot,
      sessions: [
        { paneKey: 'structured-agent-session-home:leaf', sessionId: 'home', label: 'Home' }
      ],
      links: [],
      workers: [
        {
          paneKey: 'pane-parent',
          worktreeId: 'wt-parent',
          entry: { state: 'working', prompt: 'Parent', stateStartedAt: 100 },
          orchestration: {
            taskId: 't_parent',
            dispatchId: 'ctx_parent',
            dispatchStatus: 'dispatched',
            taskTitle: 'Parent dispatch',
            parentPaneKey: 'structured-agent-session-home:leaf'
          }
        },
        {
          paneKey: 'pane-nested-unsettled-fail',
          worktreeId: 'wt-ben',
          entry: {
            state: 'done',
            prompt: 'Nested fail',
            stateStartedAt: 150,
            mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: 150 }
          },
          orchestration: {
            taskId: 't_nested_u_fail',
            dispatchId: 'ctx_nested_u_fail',
            dispatchStatus: 'dispatched',
            taskTitle: 'Unsettled nested failure',
            parentPaneKey: 'pane-parent'
          }
        },
        {
          paneKey: 'pane-nested-unsettled-cancel',
          worktreeId: 'wt-ben',
          entry: {
            state: 'done',
            prompt: 'Nested cancel',
            stateStartedAt: 160,
            mainAgent: { state: 'done', outcome: 'cancellation', stateStartedAt: 160 }
          },
          orchestration: {
            taskId: 't_nested_u_cancel',
            dispatchId: 'ctx_nested_u_cancel',
            dispatchStatus: 'dispatched',
            taskTitle: 'Unsettled nested cancellation',
            parentPaneKey: 'pane-parent'
          }
        }
      ],
      automations: [],
      runs: [],
      sessionStatus: () => null
    })

    const nestedFailedRow = built.completed.find(
      (row): row is BotWorkerRow => row.kind === 'worker' && row.dispatchId === 'ctx_nested_u_fail'
    )!
    const nestedCancelledRow = built.completed.find(
      (row): row is BotWorkerRow =>
        row.kind === 'worker' && row.dispatchId === 'ctx_nested_u_cancel'
    )!
    expect(nestedFailedRow.dot).toBe('failed')
    expect(nestedCancelledRow.dot).toBe('interrupted')
    expect(workerTaskRecord(nestedFailedRow, 'local', owners)?.persisted).toBeUndefined()
    expect(workerTaskRecord(nestedCancelledRow, 'local', owners)?.persisted).toBeUndefined()

    const derivedFailDone = worker('ctx_nested_u_fail', 'done', 'wt-ben', 200, { worker: null })
    const derivedCancelDone = worker('ctx_nested_u_cancel', 'done', 'wt-ben', 210, { worker: null })

    const orderDoneFirst = buildCommanderBoard({
      commanderHostId: 'local',
      activity: activity(
        [],
        [derivedFailDone, nestedFailedRow, derivedCancelDone, nestedCancelledRow]
      ),
      items: [],
      owners,
      events: []
    })
    const orderVerdictFirst = buildCommanderBoard({
      commanderHostId: 'local',
      activity: activity(
        [],
        [nestedFailedRow, derivedFailDone, nestedCancelledRow, derivedCancelDone]
      ),
      items: [],
      owners,
      events: []
    })

    for (const board of [orderDoneFirst, orderVerdictFirst]) {
      expect(board.failed?.map((t) => t.id)).toEqual(['worker:ctx_nested_u_fail'])
      expect(board.completed).toEqual([])
      expect(board.subtasks).toEqual([])
      expect(board.dispatches?.map((t) => [t.id, t.state])).toEqual([
        ['worker:ctx_nested_u_cancel', 'cancelled'],
        ['worker:ctx_nested_u_fail', 'failed']
      ])
    }
  })

  it('ranks non-persisted active candidates by specificity (needs-input > waiting > running) before worker-source tiebreaks in both orders', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: buildBotActivity reads only these Bot fields.
    const commanderBot = { id: 'bot-cmd', name: 'Commander', hostId: 'local' } as Bot
    const built = buildBotActivity({
      bot: commanderBot,
      sessions: [
        { paneKey: 'structured-agent-session-home:leaf', sessionId: 'home', label: 'Home' }
      ],
      links: [],
      workers: [
        {
          paneKey: 'pane-parent-active',
          worktreeId: 'wt-parent',
          entry: { state: 'working', prompt: 'Parent', stateStartedAt: 100 },
          orchestration: {
            taskId: 't_parent',
            dispatchId: 'ctx_parent_active',
            dispatchStatus: 'dispatched',
            taskTitle: 'Parent dispatch',
            parentPaneKey: 'structured-agent-session-home:leaf'
          }
        },
        {
          paneKey: 'pane-nested-active',
          worktreeId: 'wt-ben',
          entry: { state: 'working', prompt: 'Nested active', stateStartedAt: 120 },
          orchestration: {
            taskId: 't_nested_active',
            dispatchId: 'ctx_nested_active',
            dispatchStatus: 'dispatched',
            taskTitle: 'Nested active task',
            parentPaneKey: 'pane-parent-active'
          }
        }
      ],
      automations: [],
      runs: [],
      sessionStatus: () => null
    })

    const liveWorkerRow = built.workers.find((row) => row.dispatchId === 'ctx_nested_active')!
    expect(liveWorkerRow.worker).toBeNull()
    const liveWorkerRunning = workerTaskRecord(liveWorkerRow, 'local', owners)!
    expect(liveWorkerRunning.persisted).toBeUndefined()
    expect(liveWorkerRunning.state).toBe('running')

    const liveWorkerWaiting = { ...liveWorkerRunning, state: 'waiting' as const }
    const sessionCandidate = (state: 'needs-input' | 'waiting' | 'running') => ({
      id: `session:sess-${state}`,
      title: 'Nested active task',
      state,
      at: 130,
      assigneeMemberId: 'member-ben',
      assigneeLabel: null,
      source: 'session' as const,
      hostId: 'local',
      dispatchKey: liveWorkerRunning.dispatchKey
    })

    // 1. Non-persisted [session: needs-input, live worker: running] in both orders -> needs-input.
    expect(
      mergeTowerTasks([sessionCandidate('needs-input')], [liveWorkerRunning]).map((t) => t.state)
    ).toEqual(['needs-input'])
    expect(
      mergeTowerTasks([liveWorkerRunning], [sessionCandidate('needs-input')]).map((t) => t.state)
    ).toEqual(['needs-input'])

    // 2. Non-persisted [session: waiting, live worker: running] in both orders -> waiting.
    expect(
      mergeTowerTasks([sessionCandidate('waiting')], [liveWorkerRunning]).map((t) => t.state)
    ).toEqual(['waiting'])
    expect(
      mergeTowerTasks([liveWorkerRunning], [sessionCandidate('waiting')]).map((t) => t.state)
    ).toEqual(['waiting'])

    // 3. Non-persisted [session: needs-input, live worker: waiting] in both orders -> needs-input.
    expect(
      mergeTowerTasks([sessionCandidate('needs-input')], [liveWorkerWaiting]).map((t) => t.state)
    ).toEqual(['needs-input'])
    expect(
      mergeTowerTasks([liveWorkerWaiting], [sessionCandidate('needs-input')]).map((t) => t.state)
    ).toEqual(['needs-input'])

    // Equal active states still tie-break to worker in both orders, while persisted open working
    // and finished turn states still outrank non-persisted needs-input.
    expect(
      mergeTowerTasks([sessionCandidate('waiting')], [liveWorkerWaiting]).map((t) => t.source)
    ).toEqual(['worker'])
    expect(
      mergeTowerTasks([liveWorkerWaiting], [sessionCandidate('waiting')]).map((t) => t.source)
    ).toEqual(['worker'])
    const persistedOpen = { ...liveWorkerRunning, persisted: true as const }
    expect(
      mergeTowerTasks([sessionCandidate('needs-input')], [persistedOpen]).map((t) => t.state)
    ).toEqual(['running'])
    expect(
      mergeTowerTasks([persistedOpen], [sessionCandidate('needs-input')]).map((t) => t.state)
    ).toEqual(['running'])
  })
})
