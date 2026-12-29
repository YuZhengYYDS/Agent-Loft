import { isBotGroupMemberSession } from '../../../../../shared/bots/bot-group'
import {
  TOWER_STATUS_PRIORITY,
  type TowerStatus
} from '../../../../../shared/tower/tower-status-contract'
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

/** Open sessions outside every bot's home that no active session member has bound, by host and key. */
export function sessionCandidateGroups(
  inputs: TowerCandidateInputs
): Map<string, TowerSessionRow[]> {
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
  const groups = new Map<string, TowerSessionRow[]>()
  for (const row of inputs.sessionRows) {
    const identity = towerHomeKey(row.hostId, row.sessionKey)
    if (
      row.tabless ||
      isBotGroupMemberSession(row.entityId) ||
      inputs.ownedIds.has(row.view.id) ||
      homes.has(towerHomeKey(row.hostId, row.worktreeId)) ||
      bound.has(identity)
    ) {
      continue
    }
    groups.set(identity, [...(groups.get(identity) ?? []), row])
  }
  return groups
}

/** A session is its host and key: one candidate however many places it is open in, shown by its first workspace by name. */
export function sessionCandidates(inputs: TowerCandidateInputs): TowerSessionCandidate[] {
  return [...sessionCandidateGroups(inputs).values()].map((rows): TowerSessionCandidate => {
    const row = rows.reduce((first, next) => (next.worktreeId < first.worktreeId ? next : first))
    return {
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
  })
}

/** Where each candidate session is open now: the workspaces of its places, by host and key. */
export function sessionCandidatePlaces(inputs: TowerCandidateInputs): Map<string, string[]> {
  return new Map(
    [...sessionCandidateGroups(inputs)].map(([identity, rows]) => [
      identity,
      [...new Set(rows.map((row) => row.worktreeId))].sort()
    ])
  )
}

/**
 * The workspace a session is added in: its only place, or the place the user picked when it is open in
 * several; null when there is none or the pick is gone. Never a guess by order.
 */
export function resolveSessionPlace(
  places: readonly string[] | undefined,
  picked: string
): string | null {
  if (!places || places.length === 0) {
    return null
  }
  if (places.length === 1) {
    return places[0]
  }
  return places.includes(picked) ? picked : null
}

/**
 * The place of a session member's home to open: its only place, else the one recorded on the member; else,
 * of the places with a status card, the only one or the one with the strictly highest status. Never by order.
 */
export function pickHomePlace<
  T extends { worktreeId: string; status: TowerStatus; hasCard: boolean }
>(places: readonly T[], recordedWorktreeId: string): T | null {
  if (places.length === 1) {
    return places[0]
  }
  const recorded = places.filter((place) => place.worktreeId === recordedWorktreeId)
  if (recorded.length === 1) {
    return recorded[0]
  }
  const carded = places.filter((place) => place.hasCard)
  if (carded.length <= 1) {
    return carded[0] ?? null
  }
  const rank = (place: T): number => TOWER_STATUS_PRIORITY.indexOf(place.status)
  const best = Math.min(...carded.map(rank))
  const top = carded.filter((place) => rank(place) === best)
  return top.length === 1 ? top[0] : null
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
