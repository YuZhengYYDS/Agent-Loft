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
  groups: readonly Pick<BotGroup, 'hostId' | 'folderWorkspaceId' | 'members' | 'threads'>[]
  rows: readonly TowerSessionRow[]
}

const withOrigin = (row: TowerSessionRow, origin: 'home' | 'group' | 'worker'): TowerSessionRow =>
  row.view.origin === origin ? row : { ...row, view: { ...row.view, origin } }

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

/** The group-room sessions a bot holds: its seat in each group, and in each of the group's threads. */
function groupRows(
  rows: readonly TowerSessionRow[],
  groups: TowerOwnershipInputs['groups'],
  bot: { hostId: string; botId: string }
): TowerSessionRow[] {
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
    const worktreeId = folderWorkspaceKey(group.folderWorkspaceId)
    // A tab is the seat when it sits in the group's workspace on the group's host and holds the member's session.
    return rows.filter(
      (row) =>
        row.hostId === group.hostId && row.worktreeId === worktreeId && sessionIds.has(row.entityId)
    )
  })
}

/**
 * Each active member's sessions: a bot's home tabs, its group-room seats, and the workers they started
 * (one level: a card whose parentPaneKey is the pane of a session the member already holds). A session
 * member has the sessions it bound, and their workers. A session goes to the first member that claims it.
 */
export function assignTowerSessions(inputs: TowerOwnershipInputs): Map<string, TowerSessionRow[]> {
  const taken = new Set<string>()
  const owned = new Map<string, TowerSessionRow[]>()
  const claim = (rows: readonly TowerSessionRow[], origin: 'home' | 'group'): TowerSessionRow[] =>
    rows.flatMap((row) => {
      if (taken.has(row.view.id)) {
        return []
      }
      taken.add(row.view.id)
      return [withOrigin(row, origin)]
    })
  for (const member of inputs.members) {
    const { source } = member
    if (source.kind === 'bot') {
      const bot = inputs.botsByRef.get(towerBotKey(source.hostId, source.botId))
      owned.set(member.memberId, [
        ...claim(
          bot
            ? markHomeChat(
                botSessionRows(inputs.rows, {
                  hostId: bot.hostId,
                  worktreeId: folderWorkspaceKey(bot.folderWorkspaceId)
                }),
                bot
              )
            : [],
          'home'
        ),
        ...claim(groupRows(inputs.rows, inputs.groups, source), 'group')
      ])
    } else {
      owned.set(member.memberId, claim(boundSessionRows(inputs.rows, source), 'home'))
    }
  }
  // A pane key held on two hosts names no one pane, so its workers belong to nobody.
  const hostsOfPane = new Map<string, Set<string>>()
  for (const row of inputs.rows) {
    if (row.paneKey) {
      hostsOfPane.set(row.paneKey, (hostsOfPane.get(row.paneKey) ?? new Set()).add(row.hostId))
    }
  }
  for (const [memberId, rows] of owned) {
    const panes = new Set(
      rows.flatMap((row) =>
        row.paneKey && hostsOfPane.get(row.paneKey)?.size === 1 ? [row.paneKey] : []
      )
    )
    const workers = inputs.rows.filter(
      (row) => row.parentPaneKey && panes.has(row.parentPaneKey) && !taken.has(row.view.id)
    )
    owned.set(
      memberId,
      sortTowerSessionRows([
        ...rows,
        ...claim(workers, 'home').map((row) => withOrigin(row, 'worker'))
      ])
    )
  }
  return owned
}
