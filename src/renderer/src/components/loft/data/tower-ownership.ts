import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { isBotGroupMemberSession } from '../../../../../shared/bots/bot-group'
import type { BotGroup } from '../../../../../shared/bots/bot-group-record-schema'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { TowerMemberRecord } from '../../../../../shared/tower/tower-state-contract'
import type { Bot } from '../../../../../shared/bot-types'
import { isBotHomeTab } from '../../../../../shared/bots/bot-home-tab'
import { towerBotKey } from './tower-keys'
import {
  boundSessionRows,
  botSessionRows,
  sortTowerSessionRows,
  type TowerSessionRow
} from './tower-sessions'

export type TowerOwnershipInputs = {
  /** Active members only. */
  members: readonly TowerMemberRecord[]
  /** botRefKey (host and id) to the bot as listed. */
  botsByRef: ReadonlyMap<string, Bot>
  groups: readonly (Pick<BotGroup, 'folderWorkspaceId' | 'members' | 'threads'> & {
    hostId: string
  })[]
  rows: readonly TowerSessionRow[]
}

const withOrigin = (row: TowerSessionRow, origin: 'home' | 'group' | 'worker'): TowerSessionRow =>
  row.view.origin === origin ? row : { ...row, view: { ...row.view, origin } }

const hostPaneKey = (hostId: string, paneKey: string): string => JSON.stringify([hostId, paneKey])

/** The same test the app asks for "this tab is the agent's Home"; never the title. */
function markHomeChat(rows: readonly TowerSessionRow[], bot: Bot): TowerSessionRow[] {
  return rows.map((row) =>
    isBotHomeTab(
      {
        contentType: row.view.kind === 'chat' ? 'agent-session' : 'terminal',
        entityId: row.entityId,
        worktreeId: row.worktreeId
      },
      bot
    )
      ? { ...row, view: { ...row.view, homeChat: true } }
      : row
  )
}

function botGroupSeatSessionIds(
  groups: TowerOwnershipInputs['groups'],
  bot: { hostId: string; botId: string }
): string[] {
  return groups.flatMap((group) => {
    if (group.hostId !== bot.hostId) {
      return []
    }
    return [group.members, ...(group.threads ?? []).map((thread) => thread.members)]
      .flat()
      .filter((member) => member.botId === bot.botId)
      .map((member) => member.sessionId)
  })
}

/** The group-room sessions a bot holds: its seat in each group, and in each of the group's threads. */
function groupRows(
  rows: readonly TowerSessionRow[],
  groups: TowerOwnershipInputs['groups'],
  bot: { hostId: string; botId: string },
  botFolderWorkspaceId: string | undefined
): TowerSessionRow[] {
  const botWorktreeId = botFolderWorkspaceId ? folderWorkspaceKey(botFolderWorkspaceId) : null
  return groups.flatMap((group) => {
    if (group.hostId !== bot.hostId) {
      return []
    }
    const sessionIds = new Set(
      [group.members, ...(group.threads ?? []).map((thread) => thread.members)]
        .flat()
        .filter((member) => member.botId === bot.botId)
        .map((member) => member.sessionId)
    )
    const groupWorktreeId = folderWorkspaceKey(group.folderWorkspaceId)
    // A seat lives in the member bot's home folder (or group workspace in older fixtures) on the group's host.
    return rows.filter(
      (row) =>
        row.hostId === group.hostId &&
        (row.worktreeId === botWorktreeId || row.worktreeId === groupWorktreeId) &&
        sessionIds.has(row.entityId)
    )
  })
}

function recordPaneHost(
  hostsOfPane: Map<string, Set<string>>,
  paneKey: string,
  hostId: string
): void {
  const hosts = hostsOfPane.get(paneKey)
  if (hosts) {
    hosts.add(hostId)
  } else {
    hostsOfPane.set(paneKey, new Set([hostId]))
  }
}

/**
 * Each active member's sessions: a bot's group-room seats, its home tabs, and the workers they started
 * (transitively along same-host `(hostId, parentPaneKey)` chains with cycle detection, including
 * workers whose parent group/home session is currently tabless/cardless). A session member has the
 * sessions it bound, and their workers. A session goes to the first member that claims it.
 */
export function assignTowerSessions(inputs: TowerOwnershipInputs): Map<string, TowerSessionRow[]> {
  const taken = new Set<string>()
  const owned = new Map<string, TowerSessionRow[]>()
  const claim = (
    rows: readonly TowerSessionRow[],
    origin: 'home' | 'group' | 'worker'
  ): TowerSessionRow[] =>
    rows.flatMap((row) => {
      if (taken.has(row.view.id)) {
        return []
      }
      taken.add(row.view.id)
      return [withOrigin(row, origin)]
    })
  const memberSeedPanes = new Map<string, { hostId: string; panes: Set<string> }>()
  for (const member of inputs.members) {
    const { source } = member
    if (source.kind === 'bot') {
      const bot = inputs.botsByRef.get(towerBotKey(source.hostId, source.botId))
      // Claim group seats first so bot-group-member-* rows sitting in bot.folderWorkspaceId keep origin 'group'.
      // Never reclaim stale/invalid bot-group-member-* rows under Home fallback if groupRows rejected them.
      const homeRows = bot
        ? markHomeChat(
            botSessionRows(inputs.rows, {
              hostId: bot.hostId,
              worktreeId: folderWorkspaceKey(bot.folderWorkspaceId)
            }).filter((row) => !isBotGroupMemberSession(row.entityId)),
            bot
          )
        : []
      const claimed = [
        ...claim(groupRows(inputs.rows, inputs.groups, source, bot?.folderWorkspaceId), 'group'),
        ...claim(homeRows, 'home')
      ]
      owned.set(member.memberId, claimed)
      const panes = new Set<string>(claimed.flatMap((row) => (row.paneKey ? [row.paneKey] : [])))
      for (const sessionId of botGroupSeatSessionIds(inputs.groups, source)) {
        panes.add(chatPaneKey(sessionId))
      }
      if (bot?.chatSessionId) {
        panes.add(chatPaneKey(bot.chatSessionId))
      }
      memberSeedPanes.set(member.memberId, { hostId: source.hostId, panes })
    } else {
      const claimed = claim(boundSessionRows(inputs.rows, source), 'home')
      owned.set(member.memberId, claimed)
      memberSeedPanes.set(member.memberId, {
        hostId: source.hostId,
        panes: new Set(claimed.flatMap((row) => (row.paneKey ? [row.paneKey] : [])))
      })
    }
  }
  // A pane key held on two hosts names no one pane, so its workers belong to nobody.
  const hostsOfPane = new Map<string, Set<string>>()
  for (const row of inputs.rows) {
    if (row.paneKey) {
      recordPaneHost(hostsOfPane, row.paneKey, row.hostId)
    }
  }
  for (const { hostId, panes } of memberSeedPanes.values()) {
    for (const paneKey of panes) {
      recordPaneHost(hostsOfPane, paneKey, hostId)
    }
  }
  const rootPaneOwner = new Map<string, string>()
  for (const [memberId, { hostId, panes }] of memberSeedPanes) {
    for (const paneKey of panes) {
      const qualified = hostPaneKey(hostId, paneKey)
      if (hostsOfPane.get(paneKey)?.size === 1 && !rootPaneOwner.has(qualified)) {
        rootPaneOwner.set(qualified, memberId)
      }
    }
  }
  const parentByHostPane = new Map<string, string>()
  for (const row of inputs.rows) {
    if (row.paneKey && row.parentPaneKey && hostsOfPane.get(row.paneKey)?.size === 1) {
      parentByHostPane.set(hostPaneKey(row.hostId, row.paneKey), row.parentPaneKey)
    }
  }
  const resolveOwnerMember = (hostId: string, startParentPaneKey: string): string | null => {
    const visited = new Set<string>()
    let current: string | undefined = startParentPaneKey
    while (current && !visited.has(current)) {
      if (hostsOfPane.get(current)?.size !== 1) {
        return null
      }
      const qualified = hostPaneKey(hostId, current)
      const owner = rootPaneOwner.get(qualified)
      if (owner) {
        return owner
      }
      visited.add(current)
      current = parentByHostPane.get(qualified)
    }
    return null
  }
  const workersByMember = new Map<string, TowerSessionRow[]>()
  for (const row of inputs.rows) {
    if (!row.parentPaneKey || taken.has(row.view.id)) {
      continue
    }
    const owner = resolveOwnerMember(row.hostId, row.parentPaneKey)
    if (!owner) {
      continue
    }
    const list = workersByMember.get(owner)
    if (list) {
      list.push(row)
    } else {
      workersByMember.set(owner, [row])
    }
  }
  for (const [memberId, rows] of owned) {
    const workers = workersByMember.get(memberId) ?? []
    owned.set(memberId, sortTowerSessionRows([...rows, ...claim(workers, 'worker')]))
  }
  return owned
}
