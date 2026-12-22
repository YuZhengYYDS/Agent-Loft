import type { Bot } from '../../../../../shared/bot-types'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { TowerState } from '../../../../../shared/tower/tower-state-contract'
import { botRefKey } from '@/lib/bot-hosts'
import { towerBotKey, towerHomeKey } from './tower-keys'
import type {
  TowerAddCandidate,
  TowerBotCandidate,
  TowerSessionCandidate
} from '../tower-view-contract'
import type { TowerOwnershipInputs } from './tower-ownership'
import type { TowerSessionRow } from './tower-sessions'

export type TowerCandidateInputs = {
  state: TowerState
  bots: readonly Bot[]
  sessionRows: readonly TowerSessionRow[]
  groups: TowerOwnershipInputs['groups']
  /** Ids of sessions an active member holds. */
  ownedIds: ReadonlySet<string>
  agentLabel: (agent: string) => string
  formatEmployeeNo: (n: number) => string
}

/** Listed bots that are not active members, a removed one with the number it had. */
export function botCandidates(inputs: TowerCandidateInputs): TowerBotCandidate[] {
  const active = new Set<string>()
  const earlier = new Map<string, number>()
  for (const member of inputs.state.members) {
    if (member.source.kind !== 'bot') {
      continue
    }
    const key = towerBotKey(member.source.hostId, member.source.botId)
    if (member.presence === 'active') {
      active.add(key)
    } else {
      earlier.set(key, member.employeeNo)
    }
  }
  return inputs.bots.flatMap((bot): TowerBotCandidate[] => {
    const key = botRefKey(bot)
    if (active.has(key)) {
      return []
    }
    const number = earlier.get(key)
    return [
      {
        kind: 'bot',
        hostId: bot.hostId,
        botId: bot.id,
        name: bot.name,
        avatar: bot,
        agentLabel: inputs.agentLabel(bot.agent),
        employeeNo: number === undefined ? null : inputs.formatEmployeeNo(number)
      }
    ]
  })
}

/** Sessions outside every bot's home that no active session member has bound. */
export function sessionCandidates(inputs: TowerCandidateInputs): TowerSessionCandidate[] {
  const homes = new Set(
    inputs.bots.map((bot) => towerHomeKey(bot.hostId, folderWorkspaceKey(bot.folderWorkspaceId)))
  )
  for (const group of inputs.groups) {
    homes.add(towerHomeKey(group.hostId, folderWorkspaceKey(group.folderWorkspaceId)))
  }
  const bound = new Set<string>()
  for (const member of inputs.state.members) {
    if (member.presence === 'active' && member.source.kind === 'session') {
      const { hostId, sessionKeys } = member.source
      sessionKeys.forEach((key) => bound.add(towerHomeKey(hostId, key)))
    }
  }
  // A session is its host and key; the same one seen in two workspaces mid-move is one candidate.
  const seen = new Set<string>()
  return inputs.sessionRows.flatMap((row): TowerSessionCandidate[] => {
    const identity = towerHomeKey(row.hostId, row.sessionKey)
    if (
      inputs.ownedIds.has(row.view.id) ||
      homes.has(towerHomeKey(row.hostId, row.worktreeId)) ||
      bound.has(identity) ||
      seen.has(identity)
    ) {
      return []
    }
    seen.add(identity)
    return [
      {
        kind: 'session',
        sessionKey: row.sessionKey,
        hostId: row.hostId,
        worktreeId: row.worktreeId,
        agent: row.agent,
        agentLabel: inputs.agentLabel(row.agent),
        title: row.view.title,
        workspace: row.view.workspace,
        model: row.view.model,
        status: row.view.status
      }
    ]
  })
}

export function towerCandidates(inputs: TowerCandidateInputs): TowerAddCandidate[] {
  return [...botCandidates(inputs), ...sessionCandidates(inputs)]
}

/** The one session candidate with this host and key; null when none or several match. */
export function findSessionCandidate(
  candidates: readonly TowerAddCandidate[],
  session: { hostId: string; sessionKey: string }
): TowerSessionCandidate | null {
  const matches = candidates.filter(
    (c): c is TowerSessionCandidate =>
      c.kind === 'session' && c.hostId === session.hostId && c.sessionKey === session.sessionKey
  )
  return matches.length === 1 ? matches[0] : null
}
