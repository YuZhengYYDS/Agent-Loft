import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { projectOfficeSessions } from '../office-state-model'
import { botSessionRows, buildTowerSessionRows } from './tower-sessions'

const HOME = folderWorkspaceKey('home-ada')

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these fields.
const ada = { id: 'a1', name: 'Ada', hostId: 'local', folderWorkspaceId: 'home-ada' } as Bot

function chatTab(id: string, executionHostId: string | undefined): Tab {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these fields.
  return {
    id,
    entityId: `chat-${id}`,
    contentType: 'agent-session',
    worktreeId: HOME,
    label: `Chat ${id}`,
    createdAt: 1,
    agentSessionAgent: 'claude',
    executionHostId
  } as Tab
}

function card(over: Partial<DashboardCard>): DashboardCard {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these fields.
  return {
    paneKey: 'pane',
    agentType: 'claude',
    bucket: 'idle',
    dotState: 'idle',
    unseen: false,
    task: 'Write docs',
    worktreeId: HOME,
    tabId: 't1',
    executionHostId: 'local',
    statusUpdatedAt: 500,
    ...over
  } as DashboardCard
}

const workspace = (executionHostId: string) => ({
  repoId: 'r',
  worktreeId: HOME,
  repoName: 'repo',
  worktreeName: 'home',
  executionHostId
})

function project(tabs: Tab[], cards: DashboardCard[], hosts: string[]) {
  return projectOfficeSessions({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only cards and workspaces.
    snapshot: { cards, workspaces: hosts.map(workspace) } as never,
    bots: [ada],
    tabs,
    launches: [],
    front: null
  })
}

describe('tower session rows', () => {
  it('keeps the id the office jumps with, and maps status, question and model', () => {
    const { rows, targets } = project(
      [chatTab('t1', 'local')],
      [
        card({
          paneKey: chatPaneKey('chat-t1'),
          bucket: 'attention',
          dotState: 'blocked',
          askSummary: 'Approve the edit?'
        })
      ],
      ['local']
    )
    const facts = new Map([
      [
        chatPaneKey('chat-t1'),
        { model: 'sonnet', pendingInputOrApproval: false, dispatchStatus: null, taskTitle: null }
      ]
    ])
    const [row] = buildTowerSessionRows(rows, facts)
    expect(targets.has(row.view.id)).toBe(true)
    expect(row.view).toMatchObject({
      kind: 'chat',
      status: 'needs-input',
      pendingQuestion: 'Approve the edit?',
      model: 'sonnet',
      updatedAt: 500
    })
    expect(row.sessionKey).toBe(chatPaneKey('chat-t1'))
    expect(row).toMatchObject({ hostId: 'local', worktreeId: HOME, task: 'Write docs' })
  })

  it('skips an unstamped tab that two hosts could own', () => {
    const { rows } = project([chatTab('t1', undefined)], [], ['local', 'runtime:x'])
    expect(rows).toEqual([])
  })

  it('groups a bot home by host and workspace only', () => {
    const { rows } = project([chatTab('t1', 'local')], [], ['local'])
    const built = buildTowerSessionRows(rows, new Map())
    expect(built.map((r) => [r.view.kind, r.view.status, r.view.updatedAt])).toEqual([
      ['chat', 'idle', null]
    ])
    expect(botSessionRows(built, { hostId: 'local', worktreeId: HOME })).toHaveLength(1)
    expect(botSessionRows(built, { hostId: 'runtime:x', worktreeId: HOME })).toHaveLength(0)
    expect(botSessionRows(built, { hostId: 'local', worktreeId: 'other' })).toHaveLength(0)
  })
})
