import { chatPaneKey } from '../../../../shared/agent-session/view/chat-pane-address'
import {
  dashboardCardDisplayState,
  type DashboardCard,
  type DashboardRevealAgentArgs,
  type DashboardSnapshot,
  type DashboardWorkspace
} from '../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { Bot } from '../../../../shared/bot-types'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import type { Tab } from '../../../../shared/workspace-layout/tab-groups/tab-types'
import type { TerminalTab } from '../../../../shared/workspace-layout/terminal-tab-types'

export type OfficeSession = {
  id: string
  agent: string
  title: string
  workspace: string
  status: 'running' | 'queued' | 'failed' | 'succeeded' | 'idle' | 'cancelled'
  detail: string
  active: boolean
  timestamp: number
  kind: 'terminal' | 'chat' | 'bot'
}

const priority = { running: 0, queued: 1, failed: 2, succeeded: 3, cancelled: 4, idle: 5 }

function officeAgent(agent: string): string {
  switch (agent) {
    case 'antigravity':
      return 'agy'
    case 'claude-agent-teams':
    case 'claude-code':
      return 'claude'
    default:
      return agent
  }
}

function officeStatus(
  card: DashboardCard | undefined,
  terminal?: TerminalTab
): OfficeSession['status'] {
  if (!card) {
    const outcome = terminal?.agentLaunchPane?.outcome?.kind
    return outcome === 'not-started' ? 'failed' : outcome === 'unconfirmed' ? 'queued' : 'idle'
  }
  switch (dashboardCardDisplayState(card)) {
    case 'monitoring':
    case 'working':
      return 'running'
    case 'blocked':
    case 'waiting':
    case 'unconfirmed':
      return 'queued'
    case 'failed':
      return 'failed'
    case 'interrupted':
      return 'cancelled'
    case 'done':
      return 'succeeded'
    case 'idle':
      return 'idle'
  }
}

function line(value: string | null | undefined): string {
  return value?.slice(0, 240).replace(/\s+/g, ' ').trim() ?? ''
}

export type OfficeTarget = DashboardRevealAgentArgs & {
  ownerTabId: string
  entityId: string
  contentType: Tab['contentType']
}

/** A projected session with the evidence it was built from, for readers that need more than its summary. */
export type OfficeRow = {
  session: OfficeSession
  target: OfficeTarget
  card: DashboardCard | undefined
  terminal: TerminalTab | undefined
  tab: Tab
}

type OfficeInputs = {
  snapshot: DashboardSnapshot
  bots: readonly Pick<Bot, 'folderWorkspaceId' | 'name' | 'hostId'>[]
  tabs: readonly Tab[]
  launches: readonly TerminalTab[]
  front: Tab | null
  activeLeafId?: string | null
}

export function projectOfficeSessions({
  snapshot,
  bots,
  tabs,
  launches,
  front,
  activeLeafId
}: OfficeInputs): {
  sessions: OfficeSession[]
  targets: Map<string, OfficeTarget>
  rows: OfficeRow[]
} {
  const workspaces = new Map<string, DashboardWorkspace[]>()
  for (const workspace of snapshot.workspaces ?? []) {
    const rows = workspaces.get(workspace.worktreeId) ?? []
    rows.push(workspace)
    workspaces.set(workspace.worktreeId, rows)
  }
  const cards = new Map<string, DashboardCard[]>()
  for (const card of snapshot.cards) {
    for (const key of [card.tabId, card.paneKey]) {
      const rows = cards.get(key) ?? []
      rows.push(card)
      cards.set(key, rows)
    }
  }
  const terminals = new Map(
    launches.map((term) => [JSON.stringify([term.worktreeId, term.id]), term])
  )
  const targets = new Map<string, OfficeTarget>()
  const sessions: OfficeSession[] = []
  const rows: OfficeRow[] = []
  for (const tab of tabs) {
    const chat = tab.contentType === 'agent-session'
    if (!chat && tab.contentType !== 'terminal') {
      continue
    }
    const owners = workspaces.get(tab.worktreeId) ?? []
    // An unstamped tab shared by two hosts has no safe destination.
    if (!tab.executionHostId && owners.length > 1) {
      continue
    }
    const workspace = owners.find(
      (w) => !tab.executionHostId || w.executionHostId === tab.executionHostId
    )
    const terminal = chat
      ? undefined
      : terminals.get(JSON.stringify([tab.worktreeId, tab.entityId]))
    const host = tab.executionHostId ?? workspace?.executionHostId
    const bot = chat
      ? bots.find(
          (b) => b.hostId === host && folderWorkspaceKey(b.folderWorkspaceId) === tab.worktreeId
        )
      : undefined
    // A chat's stable pane key names its conversation, even after it moves to a new tab.
    const key = chat ? chatPaneKey(tab.entityId) : tab.entityId
    const matches = cards
      .get(key)
      ?.filter((c) => c.worktreeId === tab.worktreeId && (!host || c.executionHostId === host))
    const fallback = chat ? tab.agentSessionAgent : terminal?.launchAgent
    if (!matches?.length && (!workspace || !fallback)) {
      continue
    }
    for (const card of matches?.length ? matches : [undefined]) {
      const owner = card ?? workspace
      if (!owner || !owner.executionHostId) {
        continue
      }
      const leafId = chat ? null : (card?.leafId ?? terminal?.agentLaunchPane?.leafId ?? null)
      const id = JSON.stringify([
        owner.executionHostId,
        tab.worktreeId,
        tab.id,
        tab.entityId,
        leafId
      ])
      if (targets.has(id)) {
        continue
      }
      const agent = officeAgent(
        card?.agentType && card.agentType !== 'unknown' ? card.agentType : (fallback ?? 'unknown')
      )
      const project = [owner.repoName, owner.worktreeName].filter(Boolean)
      const title =
        line(tab.customLabel) ||
        line(card?.conversationName) ||
        line(card?.task) ||
        line(tab.generatedLabel) ||
        line(tab.label) ||
        agent
      const detail =
        [card?.askSummary, card?.lastAgentMessage, card?.lastUserMessage, card?.task]
          .map(line)
          .find((text) => text && text !== title) ?? ''
      const session: OfficeSession = {
        id,
        agent,
        title,
        workspace: [...new Set([owner.hostLabel, bot?.name, ...project].filter(Boolean))].join(
          ' / '
        ),
        detail,
        active: tab === front && (!leafId || !activeLeafId || activeLeafId === leafId),
        status: officeStatus(card, terminal),
        timestamp:
          card?.statusUpdatedAt || card?.finishedAt || card?.stateChangedAt || tab.createdAt,
        kind: bot ? 'bot' : chat || tab.viewMode === 'chat' ? 'chat' : 'terminal'
      }
      const target: OfficeTarget = {
        repoId: owner.repoId,
        worktreeId: tab.worktreeId,
        executionHostId: owner.executionHostId,
        tabId: chat ? tab.id : tab.entityId,
        leafId,
        ownerTabId: tab.id,
        entityId: tab.entityId,
        contentType: tab.contentType
      }
      sessions.push(session)
      targets.set(id, target)
      rows.push({ session, target, card, terminal, tab })
    }
  }
  sessions.sort((a, b) => priority[a.status] - priority[b.status] || b.timestamp - a.timestamp)
  return { sessions, targets, rows }
}
