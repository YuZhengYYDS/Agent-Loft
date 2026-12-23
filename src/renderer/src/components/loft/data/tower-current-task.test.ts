import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { formatTowerEmployeeNo } from '../../../../../shared/tower/tower-employee-no'
import { planTowerFloors } from '../../../../../shared/tower/tower-floor-plan'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { botRefKey } from '@/lib/bot-hosts'
import { projectOfficeSessions } from '../office-state-model'
import { buildTowerSessionRows } from './tower-sessions'
import { buildTowerView } from './tower-view-build'

const HOME = folderWorkspaceKey('home-ada')

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the builders read only these fields.
const ADA = {
  id: 'a1',
  name: 'Ada',
  hostId: 'local',
  agent: 'claude',
  avatar: null,
  avatarColor: null,
  avatarOutfit: null,
  folderWorkspaceId: 'home-ada',
  paused: false
} as Bot

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these fields.
const TAB = {
  id: 't1',
  entityId: 'chat-t1',
  contentType: 'agent-session',
  worktreeId: HOME,
  label: 'Chat t1',
  createdAt: 1,
  agentSessionAgent: 'claude',
  executionHostId: 'local'
} as Tab

const STATE = applyTowerIntent(
  emptyTowerState(),
  {
    type: 'sync-bots',
    listing: {
      hostId: 'local',
      complete: true,
      readAt: 1,
      bots: [{ botId: 'a1', name: 'Ada', createdAt: 1 }]
    }
  },
  { now: 1, newId: () => 'm1' }
).state

/** Ada as the office shows her when her one chat has this status card. */
function adaWith(over: Partial<DashboardCard>) {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these fields.
  const card = {
    paneKey: chatPaneKey('chat-t1'),
    agentType: 'claude',
    task: 'Getting set up',
    worktreeId: HOME,
    tabId: 't1',
    executionHostId: 'local',
    unseen: false,
    finishedAt: null,
    statusUpdatedAt: 500,
    ...over
  } as DashboardCard
  const { rows } = projectOfficeSessions({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only cards and workspaces.
    snapshot: {
      cards: [card],
      workspaces: [
        {
          repoId: 'r',
          worktreeId: HOME,
          repoName: 'repo',
          worktreeName: 'home',
          executionHostId: 'local'
        }
      ]
    } as never,
    bots: [ADA],
    tabs: [TAB],
    launches: [],
    front: null
  })
  const view = buildTowerView({
    ready: true,
    botsEnabled: true,
    state: STATE,
    plan: planTowerFloors(STATE),
    botsByRef: new Map([[botRefKey(ADA), ADA]]),
    bots: [ADA],
    sessionRows: buildTowerSessionRows(rows, new Map()),
    groups: [],
    board: null,
    deps: {
      hostOffline: () => false,
      hostLabel: () => null,
      specialties: new Map(),
      templateTitle: () => null,
      agentLabel: (agent) => agent,
      formatEmployeeNo: formatTowerEmployeeNo,
      personMascotId: () => 'A1',
      itemFacts: () => null,
      extraTasks: () => []
    }
  })
  const [ada] = view.members
  return {
    status: ada.status,
    task: ada.task,
    recent: ada.recentTasks.map((t) => ({ title: t.title, state: t.state, at: t.at }))
  }
}

describe('current task and recent tasks of a member', () => {
  it('names a current task only while a session is in progress', () => {
    const record = (state: string) => [{ title: 'Getting set up', state, at: 500 }]
    expect(adaWith({ bucket: 'working', dotState: 'working' })).toEqual({
      status: 'running',
      task: 'Getting set up',
      recent: record('running')
    })
    expect(adaWith({ bucket: 'attention', dotState: 'blocked' })).toEqual({
      status: 'needs-input',
      task: 'Getting set up',
      recent: record('needs-input')
    })
    expect(adaWith({ bucket: 'working', dotState: 'working', workingMode: 'monitoring' })).toEqual({
      status: 'waiting',
      task: 'Getting set up',
      recent: record('waiting')
    })
  })

  it('keeps an ended request as a recent task only, with the outcome its card reports', () => {
    const done = { bucket: 'done', dotState: 'done', finishedAt: 400 } as const
    expect(adaWith({ ...done, unseen: true })).toEqual({
      status: 'completed',
      task: null,
      recent: [{ title: 'Getting set up', state: 'completed', at: 400 }]
    })
    expect(adaWith({ ...done, verdict: 'failed' })).toEqual({
      status: 'failed',
      task: null,
      recent: [{ title: 'Getting set up', state: 'failed', at: 400 }]
    })
    expect(adaWith({ ...done, verdict: 'interrupted' })).toEqual({
      status: 'cancelled',
      task: null,
      recent: [{ title: 'Getting set up', state: 'cancelled', at: 400 }]
    })
  })

  it('keeps the same record, at its finish time, when the owner sees the result', () => {
    const done = { dotState: 'done', finishedAt: 400, statusUpdatedAt: 404 } as const
    const record = [{ title: 'Getting set up', state: 'completed', at: 400 }]
    expect(adaWith({ ...done, bucket: 'done', unseen: true })).toEqual({
      status: 'completed',
      task: null,
      recent: record
    })
    expect(adaWith({ ...done, bucket: 'idle', unseen: false })).toEqual({
      status: 'idle',
      task: null,
      recent: record
    })
  })

  it('times a record by the status clock only when its card has no finish time', () => {
    expect(
      adaWith({ bucket: 'done', dotState: 'done', verdict: 'failed', finishedAt: null }).recent
    ).toEqual([{ title: 'Getting set up', state: 'failed', at: 500 }])
    // A running card's finishedAt is an earlier turn's.
    expect(adaWith({ bucket: 'working', dotState: 'working', finishedAt: 400 }).recent).toEqual([
      { title: 'Getting set up', state: 'running', at: 500 }
    ])
  })

  it('invents no outcome for an idle session whose card reports no ended turn', () => {
    expect(adaWith({ bucket: 'idle', dotState: 'idle', finishedAt: 400 })).toEqual({
      status: 'idle',
      task: null,
      recent: []
    })
  })
})
