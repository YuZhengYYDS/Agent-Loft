import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import { botOthersWorkScope } from '../../../../../shared/bots/bot-others-work'
import { reuseEqualJson } from '../../../../../shared/reuse-equal-json'
import { formatTowerEmployeeNo } from '../../../../../shared/tower/tower-employee-no'
import { planTowerFloors } from '../../../../../shared/tower/tower-floor-plan'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import type { TowerIntent, TowerState } from '../../../../../shared/tower/tower-state-contract'
import type { TowerSessionRow } from './tower-sessions'
import { botRefKey } from '@/lib/bot-hosts'
import type { TowerMemberDeps } from './tower-members'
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

  it('trusts an active persisted worker dispatch over a finished chat session turn for the same dispatchId', () => {
    const doneTurnSession: TowerSessionRow = {
      ...row('w-bg', 'completed', FABLE),
      dispatchId: 'ctx_open_dispatch',
      task: 'Wait for background CI'
    }
    const v = view(
      state,
      [doneTurnSession],
      deps({
        extraTasks: (memberId) =>
          memberId === state.commanderMemberId
            ? [
                {
                  id: 'worker:ctx_open_dispatch',
                  title: 'Wait for background CI',
                  state: 'running',
                  at: 180,
                  assigneeMemberId: null,
                  assigneeLabel: 'codex',
                  source: 'worker',
                  hostId: 'local',
                  dispatchKey: JSON.stringify(['local', 'ctx_open_dispatch'])
                }
              ]
            : []
      })
    )
    const commander = v.members.find((m) => m.isCommander)
    expect(commander?.recentTasks.map((t) => [t.title, t.state, t.source])).toEqual([
      ['Wait for background CI', 'running', 'worker']
    ])
  })
})
