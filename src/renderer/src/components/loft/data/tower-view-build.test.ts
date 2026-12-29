import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import { buildBotActivity, type BotWorkerRow } from '../../../../../shared/bots/bot-activity-model'
import { recordedWorkerRow } from '../../../../../shared/bots/bot-activity-recorded-workers'
import { botOthersWorkScope } from '../../../../../shared/bots/bot-others-work'
import type { OrchestrationSessionWorker } from '../../../../../shared/orchestration-session-workers'
import { reuseEqualJson } from '../../../../../shared/reuse-equal-json'
import { formatTowerEmployeeNo } from '../../../../../shared/tower/tower-employee-no'
import { planTowerFloors } from '../../../../../shared/tower/tower-floor-plan'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import type { TowerIntent, TowerState } from '../../../../../shared/tower/tower-state-contract'
import type { TowerSessionRow } from './tower-sessions'
import { botRefKey } from '@/lib/bot-hosts'
import { mergeTowerTasks, type TowerMemberDeps } from './tower-members'
import { buildCommanderBoard, workerTaskRecord } from './tower-tasks'
import { buildTowerView, NOT_READY_TOWER_VIEW } from './tower-view-build'

function bot(id: string, name: string, over: Partial<Bot> = {}): Bot {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the builders read only these fields.
  return {
    id,
    name,
    hostId: 'local',
    agent: 'claude',
    avatar: 'mascot:R3',
    avatarColor: '#b3dbf4',
    avatarOutfit: 'tie',
    folderWorkspaceId: `folder-${id}`,
    paused: false,
    createdAt: id.length,
    ...over
  } as Bot
}

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the model is read from launch.
const ADA = bot('a1', 'Ada', { launch: { model: 'opus-picked' } as Bot['launch'] })
const BEN = bot('b2', 'Ben', {
  paused: true,
  avatar: 'upload:abc',
  generatedOverMascot: 'mascot:D1'
})
const FABLE = bot('c3', 'Fable 5.2')

let counter = 0
const env = { now: 1, newId: () => `m${++counter}` }

function stateOf(bots: readonly Bot[], extra: readonly TowerIntent[] = []): TowerState {
  counter = 0
  let state = emptyTowerState()
  const intents: TowerIntent[] = [
    {
      type: 'sync-bots',
      listing: {
        hostId: 'local',
        complete: true,
        readAt: 1,
        bots: bots.map((b, i) => ({ botId: b.id, name: b.name, createdAt: i + 1 }))
      }
    },
    ...extra
  ]
  for (const intent of intents) {
    state = applyTowerIntent(state, intent, env).state
  }
  return state
}

function row(
  sessionKey: string,
  status: TowerSessionRow['view']['status'],
  bot: Bot
): TowerSessionRow {
  return {
    view: {
      id: `sess-${sessionKey}`,
      title: `Chat ${sessionKey}`,
      kind: 'chat',
      origin: 'home',
      homeChat: false,
      status,
      workspace: 'repo / main',
      model: status === 'running' ? 'live-model' : null,
      pendingQuestion: status === 'needs-input' ? 'Approve?' : null,
      updatedAt: 100,
      active: false
    },
    sessionKey,
    hostId: bot.hostId,
    worktreeId: `folder:${bot.folderWorkspaceId}`,
    agent: 'claude',
    task: `Task ${sessionKey}`,
    endedTurn: null,
    finishedAt: null,
    paneKey: null,
    entityId: `entity-${sessionKey}`,
    parentPaneKey: null,
    hasCard: false
  }
}

const deps = (over: Partial<TowerMemberDeps> = {}): TowerMemberDeps => ({
  hostOffline: () => false,
  hostLabel: () => null,
  specialties: new Map([[botRefKey(ADA), 'Writes Rust']]),
  templateTitle: () => 'Reviewer',
  agentLabel: (agent) => `label:${agent}`,
  formatEmployeeNo: formatTowerEmployeeNo,
  personMascotId: ({ avatar, generatedOverMascot }) =>
    avatar === 'mascot:R3' ? 'R3' : generatedOverMascot === 'mascot:D1' ? 'D1' : 'A1',
  itemFacts: () => null,
  extraTasks: () => [],
  ...over
})

function view(state: TowerState, rows: TowerSessionRow[], d = deps(), ready = true) {
  const bots = [ADA, BEN, FABLE]
  return buildTowerView({
    ready,
    botsEnabled: true,
    state,
    plan: planTowerFloors(state),
    botsByRef: new Map(bots.map((b) => [botRefKey(b), b])),
    bots,
    sessionRows: rows,
    groups: [],
    board: null,
    deps: d
  })
}

describe('buildTowerView', () => {
  const state = stateOf([ADA, BEN, FABLE])

  it('never renders an empty office while not ready', () => {
    const loading = view(state, [], deps(), false)
    expect(loading).toBe(NOT_READY_TOWER_VIEW)
    expect(loading).toMatchObject({ ready: false, floors: [], members: [], candidates: [] })
  })

  it('assembles member fields from the bot, the live session and the caches', () => {
    const v = view(state, [row('s1', 'running', ADA)])
    const ada = v.members.find((m) => m.name === 'Ada')
    expect(ada).toMatchObject({
      employeeNo: 'AL-0001',
      role: 'Reviewer',
      specialty: 'Writes Rust',
      agentLabel: 'label:claude',
      model: 'live-model',
      hostLabel: null,
      paused: false,
      status: 'running',
      task: 'Task s1',
      workspace: 'repo / main',
      person: { mascotId: 'R3', outfit: 'tie' }
    })
    expect(ada?.avatar.avatar).toBe('mascot:R3')
    expect(v.counts).toEqual({ members: 3, working: 1, needsInput: 0, failed: 0 })
  })

  it('falls back to the bot launch model and keeps a paused bot idle', () => {
    const v = view(state, [])
    expect(v.members.find((m) => m.name === 'Ada')?.model).toBe('opus-picked')
    const ben = v.members.find((m) => m.name === 'Ben')
    expect(ben).toMatchObject({ paused: true, status: 'idle', model: null })
    expect(ben?.person.mascotId).toBe('D1')
  })

  it('is offline only for a host known offline, and a host label is passed through', () => {
    const v = view(
      state,
      [row('s1', 'running', ADA)],
      deps({ hostOffline: () => true, hostLabel: () => 'Mac mini' })
    )
    expect(v.members.every((m) => m.status === 'offline' && m.hostLabel === 'Mac mini')).toBe(true)
  })

  it('merges several sessions by priority and counts a member once', () => {
    const v = view(state, [row('s1', 'running', ADA), row('s2', 'needs-input', ADA)])
    const ada = v.members.find((m) => m.name === 'Ada')
    expect(ada?.status).toBe('needs-input')
    expect(ada?.pendingQuestion).toBe('Approve?')
    expect(ada?.sessions.map((s) => s.id)).toEqual(['sess-s2', 'sess-s1'])
    expect(v.counts).toMatchObject({ needsInput: 1, working: 0 })
  })

  it('keeps the commander on the top floor and the others by seat', () => {
    const v = view(state, [])
    const top = v.floors[0]
    expect(top.kind).toBe('commander')
    expect(top.kind === 'commander' && top.commander?.name).toBe('Fable 5.2')
    expect(v.floors[1]).toMatchObject({ kind: 'regular', floor: 1 })
    expect(v.members.map((m) => m.name)).toEqual(['Fable 5.2', 'Ada', 'Ben'])
  })

  it('lists removed bots as candidates with their old number', () => {
    const ben = state.members.find((m) => m.lastKnownName === 'Ben')!
    const removed = applyTowerIntent(
      state,
      { type: 'remove', requestId: 'r-remove', memberId: ben.memberId },
      env
    ).state
    const v = view(removed, [])
    expect(v.members.map((m) => m.name)).toEqual(['Fable 5.2', 'Ada'])
    expect(v.candidates).toEqual([
      expect.objectContaining({ kind: 'bot', botId: 'b2', name: 'Ben', employeeNo: 'AL-0002' })
    ])
  })

  it('keeps unchanged member views the same object when one status changes', () => {
    const before = view(state, [row('s1', 'running', ADA)])
    const after = reuseEqualJson(before, view(state, [row('s1', 'failed', ADA)]))
    const pick = (v: typeof before, name: string) => v.members.find((m) => m.name === name)
    expect(pick(after, 'Ada')).not.toBe(pick(before, 'Ada'))
    expect(pick(after, 'Ada')?.status).toBe('failed')
    expect(pick(after, 'Ben')).toBe(pick(before, 'Ben'))
    expect(pick(after, 'Fable 5.2')).toBe(pick(before, 'Fable 5.2'))
    expect(reuseEqualJson(after, view(state, [row('s1', 'failed', ADA)]))).toBe(after)
  })

  it('shows a needs-you item as needs-input, a session question winning, and a waiting item only with nothing running', () => {
    const facts = (over: object) => ({
      needsYou: false,
      question: null,
      needsYouTitle: null,
      waiting: false,
      waitingOn: null,
      waitingTitle: null,
      ...over
    })
    const byBot = (f: object) =>
      deps({ itemFacts: (key) => (key === botRefKey(ADA) ? { ...facts({}), ...f } : null) })
    const pick = (v: ReturnType<typeof view>) => v.members.find((m) => m.name === 'Ada')
    const asks = pick(view(state, [], byBot({ needsYou: true, question: 'Ship it?' })))
    expect(asks).toMatchObject({
      status: 'needs-input',
      pendingQuestion: 'Ship it?',
      waitingOn: null
    })
    const both = pick(
      view(state, [row('s1', 'needs-input', ADA)], byBot({ needsYou: true, question: 'Ship it?' }))
    )
    expect(both?.pendingQuestion).toBe('Approve?')
    const waits = pick(view(state, [], byBot({ waiting: true, waitingOn: 'CI' })))
    expect(waits).toMatchObject({ status: 'waiting', waitingOn: 'CI' })
    const busy = pick(
      view(state, [row('s1', 'running', ADA)], byBot({ waiting: true, waitingOn: 'CI' }))
    )
    expect(busy).toMatchObject({ status: 'running', waitingOn: null })
  })

  it('takes the current task from a session in progress, else the needs-you item, else a shown waiting item', () => {
    const facts = (over: object) => ({
      needsYou: false,
      question: null,
      needsYouTitle: null,
      waiting: false,
      waitingOn: null,
      waitingTitle: null,
      ...over
    })
    const task = (rows: TowerSessionRow[], over: object) =>
      view(
        state,
        rows,
        deps({ itemFacts: (key) => (key === botRefKey(ADA) ? facts(over) : null) })
      ).members.find((m) => m.name === 'Ada')?.task
    const asks = { needsYou: true, question: 'Which?', needsYouTitle: 'Accept case 12' }
    const waits = { waiting: true, waitingOn: 'CI', waitingTitle: 'Release 1.2' }
    expect(task([row('s1', 'running', ADA)], asks)).toBe('Task s1')
    expect(task([row('s1', 'idle', ADA)], { ...asks, ...waits })).toBe('Accept case 12')
    expect(task([row('s1', 'idle', ADA)], waits)).toBe('Release 1.2')
    expect(task([row('s1', 'idle', ADA)], {})).toBe(null)
  })

  it('excludes hidden others-work tabless cards from member status and room counts while keeping list visibility', () => {
    const othersPane = 'structured-agent-session-teammate-1:leaf'
    const othersRow: TowerSessionRow = {
      ...row('teammate-1', 'needs-input', ADA),
      paneKey: othersPane,
      entityId: 'teammate-1',
      tabless: true
    }
    const scope = botOthersWorkScope({
      chatIds: ['teammate-1'],
      paneKeys: [othersPane],
      dispatchIds: [],
      workspaces: [],
      automationIds: []
    })
    const v = view(
      state,
      [othersRow],
      deps({ othersWorkScope: (key) => (key === botRefKey(ADA) ? scope : undefined) })
    )
    const ada = v.members.find((m) => m.name === 'Ada')
    expect(ada?.status).toBe('idle')
    expect(ada?.pendingQuestion).toBe(null)
    expect(ada?.sessions).toHaveLength(1)
    expect(v.counts).toEqual({ members: 3, working: 0, needsInput: 0, failed: 0 })
  })

  it('deduplicates live session rows against recorded worker rows by (hostId, dispatchId) preferring settled DB status', () => {
    const liveWorker: TowerSessionRow = {
      ...row('w1', 'running', FABLE),
      dispatchId: 'ctx_shared',
      task: 'Audit PR'
    }
    const v = view(
      state,
      [liveWorker],
      deps({
        extraTasks: (memberId) =>
          memberId === state.commanderMemberId
            ? [
                {
                  id: 'worker:ctx_shared',
                  title: 'Audit PR',
                  state: 'completed',
                  at: 200,
                  assigneeMemberId: null,
                  assigneeLabel: 'codex',
                  source: 'worker',
                  dispatchKey: JSON.stringify(['local', 'ctx_shared'])
                },
                {
                  id: 'worker:ctx_shared',
                  title: 'Remote same dispatchId',
                  state: 'running',
                  at: 150,
                  assigneeMemberId: null,
                  assigneeLabel: 'codex',
                  source: 'worker',
                  dispatchKey: JSON.stringify(['runtime:env-1', 'ctx_shared'])
                }
              ]
            : []
      })
    )
    const commander = v.members.find((m) => m.isCommander)
    expect(commander?.recentTasks.map((t) => [t.title, t.state, t.source])).toEqual([
      ['Audit PR', 'completed', 'worker'],
      ['Remote same dispatchId', 'running', 'worker']
    ])
  })

  it('trusts an active persisted worker dispatch over a finished chat session turn for the same dispatchId in both orders', () => {
    const doneTurnSession: TowerSessionRow = {
      ...row('w-bg', 'completed', FABLE),
      dispatchId: 'ctx_open_dispatch',
      task: 'Wait for background CI'
    }
    const persistedOpenRow = recordedWorkerRow(
      {
        dispatchId: 'ctx_open_dispatch',
        taskId: 't_open',
        runId: 'r_open',
        title: 'Wait for background CI',
        agent: 'codex',
        state: 'working',
        activity: 'done',
        pendingQuestion: false,
        liveness: 'live',
        host: 'local',
        worktreeId: 'wt-bg',
        address: 'structworker_bg',
        paneKey: null,
        chatSessionId: 'chat-bg',
        startedAt: 180,
        settledAt: null
      } satisfies OrchestrationSessionWorker,
      { kind: 'chat' },
      null
    )
    const persistedOpenTask = workerTaskRecord(persistedOpenRow, 'local', {
      botMember: () => null,
      workspaceMember: () => null
    })!
    expect(persistedOpenTask.persisted).toBe(true)

    const v = view(
      state,
      [doneTurnSession],
      deps({
        extraTasks: (memberId) => (memberId === state.commanderMemberId ? [persistedOpenTask] : [])
      })
    )
    const commander = v.members.find((m) => m.isCommander)
    expect(commander?.recentTasks.map((t) => [t.title, t.state, t.source])).toEqual([
      ['Wait for background CI', 'running', 'worker']
    ])

    // Both input orders preserve genuinely persisted open working dispatch over a finished session turn.
    const finishedTurnTask = {
      id: 'session:sess-w-bg',
      title: 'Wait for background CI',
      state: 'completed' as const,
      at: 200,
      assigneeMemberId: 'm3',
      assigneeLabel: null,
      source: 'session' as const,
      hostId: 'local',
      dispatchKey: persistedOpenTask.dispatchKey
    }
    expect(mergeTowerTasks([finishedTurnTask], [persistedOpenTask]).map((t) => t.state)).toEqual([
      'running'
    ])
    expect(mergeTowerTasks([persistedOpenTask], [finishedTurnTask]).map((t) => t.state)).toEqual([
      'running'
    ])
  })

  it('never lets a live-only nested worker without persisted DB state overwrite a settled failed dispatch in either order', () => {
    const parentPane = 'pane-parent-worker'
    const childPane = 'pane-nested-worker'
    const botActivity = buildBotActivity({
      bot: FABLE,
      sessions: [
        { paneKey: 'structured-agent-session-home:leaf', sessionId: 'home', label: 'Home' }
      ],
      links: [],
      workers: [
        {
          paneKey: parentPane,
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
          paneKey: childPane,
          worktreeId: 'wt-nested',
          entry: { state: 'working', prompt: 'Nested', stateStartedAt: 120 },
          orchestration: {
            taskId: 't_nested',
            dispatchId: 'ctx_nested',
            dispatchStatus: 'dispatched',
            taskTitle: 'Nested audit',
            parentPaneKey: parentPane
          }
        }
      ],
      automations: [],
      runs: [],
      sessionStatus: () => null
    })
    const liveNestedRow = botActivity.workers.find((w) => w.dispatchId === 'ctx_nested')!
    expect(liveNestedRow.worker).toBeNull()
    const liveNestedTask = workerTaskRecord(liveNestedRow, 'local', {
      botMember: () => null,
      workspaceMember: () => null
    })!
    expect(liveNestedTask.persisted).toBeUndefined()
    expect(liveNestedTask.state).toBe('running')

    const failedSessionRow: TowerSessionRow = {
      ...row('w-nested', 'failed', FABLE),
      dispatchId: 'ctx_nested',
      task: 'Nested audit'
    }
    const v = view(
      state,
      [failedSessionRow],
      deps({
        extraTasks: (memberId) => (memberId === state.commanderMemberId ? [liveNestedTask] : [])
      })
    )
    const commander = v.members.find((m) => m.isCommander)
    expect(commander?.recentTasks.map((t) => [t.title, t.state])).toEqual([
      ['Nested audit', 'failed']
    ])

    // Both input orders ([failed, running] and [running, failed]) preserve settled failed status
    // whether failed comes from a settled session row or a persisted DB dispatch record.
    const settledSessionFailed = {
      id: 'session:sess-w-nested',
      title: 'Nested audit',
      state: 'failed' as const,
      at: 110,
      assigneeMemberId: 'm3',
      assigneeLabel: null,
      source: 'session' as const,
      hostId: 'local',
      dispatchKey: liveNestedTask.dispatchKey
    }
    const settledPersistedFailed = {
      ...liveNestedTask,
      state: 'failed' as const,
      persisted: true as const
    }
    expect(mergeTowerTasks([settledSessionFailed], [liveNestedTask]).map((t) => t.state)).toEqual([
      'failed'
    ])
    expect(mergeTowerTasks([liveNestedTask], [settledSessionFailed]).map((t) => t.state)).toEqual([
      'failed'
    ])
    expect(mergeTowerTasks([settledPersistedFailed], [liveNestedTask]).map((t) => t.state)).toEqual(
      ['failed']
    )
    expect(mergeTowerTasks([liveNestedTask], [settledPersistedFailed]).map((t) => t.state)).toEqual(
      ['failed']
    )
  })

  it('gives verified settled nested dispatch failed strict precedence over generic chat-session completed in both input orders across Recent Tasks and Commander Board', () => {
    const parentPane = 'pane-parent-settled'
    const childPane = 'pane-nested-settled'
    const botActivity = buildBotActivity({
      bot: FABLE,
      sessions: [
        { paneKey: 'structured-agent-session-home:leaf', sessionId: 'home', label: 'Home' }
      ],
      links: [],
      workers: [
        {
          paneKey: parentPane,
          worktreeId: 'wt-parent',
          entry: { state: 'working', prompt: 'Parent', stateStartedAt: 100 },
          orchestration: {
            taskId: 't_parent',
            dispatchId: 'ctx_parent_settled',
            dispatchStatus: 'dispatched',
            taskTitle: 'Parent dispatch',
            parentPaneKey: 'structured-agent-session-home:leaf'
          }
        },
        {
          paneKey: childPane,
          worktreeId: 'wt-nested',
          // Chat turn ended normally ('done'), while worker_done settled the dispatch as 'failed'.
          entry: { state: 'done', prompt: 'Nested check', stateStartedAt: 150 },
          orchestration: {
            taskId: 't_nested',
            dispatchId: 'ctx_nested_failed',
            dispatchStatus: 'failed',
            taskTitle: 'Nested verification',
            parentPaneKey: parentPane
          }
        }
      ],
      automations: [],
      runs: [],
      sessionStatus: () => null
    })

    const owners = { botMember: () => null, workspaceMember: () => null }
    const board = buildCommanderBoard({
      commanderHostId: 'local',
      activity: { ...botActivity, readAt: 200 },
      items: [],
      owners,
      events: []
    })
    expect(board.failed?.map((t) => [t.id, t.state])).toEqual([
      ['worker:ctx_nested_failed', 'failed']
    ])
    expect(board.completed).toEqual([])

    const dispatchFailedRow = botActivity.completed.find(
      (entry): entry is BotWorkerRow =>
        entry.kind === 'worker' && entry.dispatchId === 'ctx_nested_failed'
    )!
    const dispatchFailedTask = workerTaskRecord(dispatchFailedRow, 'local', owners)!
    expect(dispatchFailedTask.persisted).toBe(true)
    expect(dispatchFailedTask.state).toBe('failed')

    // Generic chat-session row whose turn ended normally as 'completed'.
    const genericCompletedSessionRow: TowerSessionRow = {
      ...row('w-nested-done', 'completed', FABLE),
      dispatchId: 'ctx_nested_failed',
      task: 'Nested verification'
    }
    const v = view(
      state,
      [genericCompletedSessionRow],
      deps({
        extraTasks: (memberId) =>
          memberId === state.commanderMemberId ? (board.dispatches ?? []) : []
      })
    )
    const commander = v.members.find((m) => m.isCommander)
    expect(
      commander?.recentTasks
        .filter((t) => t.dispatchKey === dispatchFailedTask.dispatchKey)
        .map((t) => t.state)
    ).toEqual(['failed'])

    // Bidirectional order-independence: [sessionCompleted, dispatchFailed] AND [dispatchFailed, sessionCompleted].
    const sessionCompletedTask = {
      id: 'session:sess-w-nested-done',
      title: 'Nested verification',
      state: 'completed' as const,
      at: 180,
      assigneeMemberId: 'm3',
      assigneeLabel: null,
      source: 'session' as const,
      hostId: 'local',
      dispatchKey: dispatchFailedTask.dispatchKey
    }
    expect(
      mergeTowerTasks([sessionCompletedTask], [dispatchFailedTask]).map((t) => t.state)
    ).toEqual(['failed'])
    expect(
      mergeTowerTasks([dispatchFailedTask], [sessionCompletedTask]).map((t) => t.state)
    ).toEqual(['failed'])

    // Older-host worker failed row (without persisted flag) also beats generic session completed in both orders.
    const olderHostWorkerFailed = { ...dispatchFailedTask, persisted: undefined }
    expect(
      mergeTowerTasks([sessionCompletedTask], [olderHostWorkerFailed]).map((t) => t.state)
    ).toEqual(['failed'])
    expect(
      mergeTowerTasks([olderHostWorkerFailed], [sessionCompletedTask]).map((t) => t.state)
    ).toEqual(['failed'])
  })

  it('ranks explicit turn failure and cancellation on unsettled nested dispatches above derived-from-done completed in both orders across Whiteboard and Recent Tasks', () => {
    const parentPane = 'pane-parent-unsettled'
    const childFailPane = 'pane-nested-unsettled-fail'
    const childCancelPane = 'pane-nested-unsettled-cancel'
    const botActivity = buildBotActivity({
      bot: FABLE,
      sessions: [
        { paneKey: 'structured-agent-session-home:leaf', sessionId: 'home', label: 'Home' }
      ],
      links: [],
      workers: [
        {
          paneKey: parentPane,
          worktreeId: 'wt-parent',
          entry: { state: 'working', prompt: 'Parent', stateStartedAt: 100 },
          orchestration: {
            taskId: 't_parent',
            dispatchId: 'ctx_parent_u',
            dispatchStatus: 'dispatched',
            taskTitle: 'Parent dispatch',
            parentPaneKey: 'structured-agent-session-home:leaf'
          }
        },
        {
          paneKey: childFailPane,
          worktreeId: 'wt-nested',
          entry: {
            state: 'done',
            prompt: 'Nested fail',
            stateStartedAt: 150,
            mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: 150 }
          },
          orchestration: {
            taskId: 't_nested_fail_u',
            dispatchId: 'ctx_nested_fail_u',
            dispatchStatus: 'dispatched',
            taskTitle: 'Unsettled nested failure',
            parentPaneKey: parentPane
          }
        },
        {
          paneKey: childCancelPane,
          worktreeId: 'wt-nested',
          entry: {
            state: 'done',
            prompt: 'Nested cancel',
            stateStartedAt: 160,
            mainAgent: { state: 'done', outcome: 'cancellation', stateStartedAt: 160 }
          },
          orchestration: {
            taskId: 't_nested_cancel_u',
            dispatchId: 'ctx_nested_cancel_u',
            dispatchStatus: 'dispatched',
            taskTitle: 'Unsettled nested cancellation',
            parentPaneKey: parentPane
          }
        }
      ],
      automations: [],
      runs: [],
      sessionStatus: () => null
    })

    const owners = { botMember: () => null, workspaceMember: () => null }
    const board = buildCommanderBoard({
      commanderHostId: 'local',
      activity: { ...botActivity, readAt: 200 },
      items: [],
      owners,
      events: []
    })
    // Whiteboard shows failed (never completed) for the unsettled failed nested dispatch.
    expect(board.failed?.map((t) => [t.id, t.state])).toEqual([
      ['worker:ctx_nested_fail_u', 'failed']
    ])
    expect(board.completed).toEqual([])

    const failedSessionRow: TowerSessionRow = {
      ...row('w-nested-u-fail', 'failed', FABLE),
      dispatchId: 'ctx_nested_fail_u',
      task: 'Unsettled nested failure'
    }
    const cancelledSessionRow: TowerSessionRow = {
      ...row('w-nested-u-cancel', 'cancelled', FABLE),
      dispatchId: 'ctx_nested_cancel_u',
      task: 'Unsettled nested cancellation'
    }
    const v = view(
      state,
      [failedSessionRow, cancelledSessionRow],
      deps({
        extraTasks: (memberId) =>
          memberId === state.commanderMemberId ? (board.dispatches ?? []) : []
      })
    )
    const commander = v.members.find((m) => m.isCommander)
    expect(
      commander?.recentTasks
        .filter(
          (t) =>
            t.dispatchKey === JSON.stringify(['local', 'ctx_nested_fail_u']) ||
            t.dispatchKey === JSON.stringify(['local', 'ctx_nested_cancel_u'])
        )
        .map((t) => [t.title, t.state])
    ).toEqual([
      ['Unsettled nested cancellation', 'cancelled'],
      ['Unsettled nested failure', 'failed']
    ])

    // Even when an older host emits a derived-from-done worker 'completed' without persisted settlement,
    // explicit session 'failed' / 'cancelled' strictly outranks it in BOTH input orders.
    const derivedWorkerCompleted = {
      id: 'worker:ctx_nested_fail_u',
      title: 'Unsettled nested failure',
      state: 'completed' as const,
      at: 200,
      assigneeMemberId: null,
      assigneeLabel: 'codex',
      source: 'worker' as const,
      hostId: 'local',
      dispatchKey: JSON.stringify(['local', 'ctx_nested_fail_u'])
    }
    const explicitSessionFailed = {
      id: 'session:sess-w-nested-u-fail',
      title: 'Unsettled nested failure',
      state: 'failed' as const,
      at: 150,
      assigneeMemberId: 'm3',
      assigneeLabel: null,
      source: 'session' as const,
      hostId: 'local',
      dispatchKey: derivedWorkerCompleted.dispatchKey
    }
    const explicitSessionCancelled = {
      ...explicitSessionFailed,
      state: 'cancelled' as const
    }
    expect(
      mergeTowerTasks([derivedWorkerCompleted], [explicitSessionFailed]).map((t) => t.state)
    ).toEqual(['failed'])
    expect(
      mergeTowerTasks([explicitSessionFailed], [derivedWorkerCompleted]).map((t) => t.state)
    ).toEqual(['failed'])
    expect(
      mergeTowerTasks([derivedWorkerCompleted], [explicitSessionCancelled]).map((t) => t.state)
    ).toEqual(['cancelled'])
    expect(
      mergeTowerTasks([explicitSessionCancelled], [derivedWorkerCompleted]).map((t) => t.state)
    ).toEqual(['cancelled'])

    // Verified persisted settlement and persisted open working STILL outrank non-persisted turn failure in both orders.
    const persistedSettledCompleted = { ...derivedWorkerCompleted, persisted: true as const }
    const persistedOpenWorking = {
      ...derivedWorkerCompleted,
      state: 'running' as const,
      persisted: true as const
    }
    expect(
      mergeTowerTasks([explicitSessionFailed], [persistedSettledCompleted]).map((t) => t.state)
    ).toEqual(['completed'])
    expect(
      mergeTowerTasks([persistedSettledCompleted], [explicitSessionFailed]).map((t) => t.state)
    ).toEqual(['completed'])
    expect(
      mergeTowerTasks([explicitSessionFailed], [persistedOpenWorking]).map((t) => t.state)
    ).toEqual(['running'])
    expect(
      mergeTowerTasks([persistedOpenWorking], [explicitSessionFailed]).map((t) => t.state)
    ).toEqual(['running'])
  })

  it('keeps session needs-input and waiting over a non-persisted live nested worker running in Recent Tasks', () => {
    const liveWorkerRunning = {
      id: 'worker:ctx_nested_active',
      title: 'Nested active task',
      state: 'running' as const,
      at: 120,
      assigneeMemberId: null,
      assigneeLabel: 'codex',
      source: 'worker' as const,
      hostId: 'local',
      dispatchKey: JSON.stringify(['local', 'ctx_nested_active'])
    }
    for (const expectedState of ['needs-input', 'waiting'] as const) {
      const sessionRow: TowerSessionRow = {
        ...row(`w-active-${expectedState}`, expectedState, FABLE),
        dispatchId: 'ctx_nested_active',
        task: 'Nested active task'
      }
      const v = view(
        state,
        [sessionRow],
        deps({
          extraTasks: (memberId) =>
            memberId === state.commanderMemberId ? [liveWorkerRunning] : []
        })
      )
      const commander = v.members.find((m) => m.isCommander)
      expect(
        commander?.recentTasks
          .filter((t) => t.dispatchKey === liveWorkerRunning.dispatchKey)
          .map((t) => t.state)
      ).toEqual([expectedState])
    }
  })
})
