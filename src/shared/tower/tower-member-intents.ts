import type { TowerIntent, TowerMemberRecord, TowerSessionSource } from './tower-state-contract'
import {
  addMember,
  findBot,
  indexOfMember,
  lowestFreeSeat,
  patchMember,
  releaseSeat,
  restoreMember,
  stripKeyFromRemoved,
  seat,
  type Draft,
  type Env
} from './tower-draft'

export function addBot(
  draft: Draft,
  env: Env,
  intent: Extract<TowerIntent, { type: 'add-bot' }>
): string {
  const member = findBot(draft, intent.hostId, intent.botId)
  if (!member) {
    return addMember(
      draft,
      env,
      {
        source: { kind: 'bot', hostId: intent.hostId, botId: intent.botId },
        lastKnownName: intent.name,
        roleOverride: null,
        profile: null
      },
      intent.seat,
      false
    )
  }
  if (member.presence !== 'active') {
    restoreMember(draft, member.memberId, intent.name, intent.seat)
    return member.memberId
  }
  // Only move-seat moves a seated member, so repeating an add never changes anything.
  return member.memberId
}

export function addSession(
  draft: Draft,
  env: Env,
  intent: Extract<TowerIntent, { type: 'add-session' }>
): string | null {
  // A session is named by its host and key; the workspace it sits in may change.
  const keys = new Set(intent.source.sessionKeys)
  const { hostId, worktreeId } = intent.source
  const holdsAny = (m: TowerMemberRecord): boolean =>
    m.source.kind === 'session' &&
    m.source.hostId === hostId &&
    m.source.sessionKeys.some((key) => keys.has(key))
  const bound = draft.members.find((m) => m.presence === 'active' && holdsAny(m))
  if (bound) {
    if (bound.source.kind === 'session' && bound.source.worktreeId !== worktreeId) {
      patchMember(draft, bound.memberId, { source: { ...bound.source, worktreeId } })
    }
    return bound.memberId
  }
  const returning = draft.members.find((m) => m.presence === 'removed' && holdsAny(m))
  const previous = returning?.source
  if (returning && previous?.kind === 'session') {
    const held = new Set(
      draft.members.flatMap((m) =>
        m.presence === 'active' && m.source.kind === 'session' && m.source.hostId === hostId
          ? m.source.sessionKeys
          : []
      )
    )
    const sessionKeys = [...new Set([...previous.sessionKeys, ...keys])].filter(
      (key) => !held.has(key)
    )
    patchMember(draft, returning.memberId, {
      source: { ...previous, worktreeId, sessionKeys },
      profile: { ...intent.profile },
      roleOverride: intent.role
    })
    restoreMember(draft, returning.memberId, intent.profile.name, intent.seat)
    for (const key of keys) {
      stripKeyFromRemoved(draft, hostId, key, returning.memberId)
    }
    return returning.memberId
  }
  const source: TowerSessionSource = {
    ...intent.source,
    sessionKeys: [...intent.source.sessionKeys]
  }
  return addMember(
    draft,
    env,
    {
      source,
      lastKnownName: intent.profile.name,
      roleOverride: intent.role,
      profile: { ...intent.profile }
    },
    intent.seat,
    false
  )
}

export function removeMember(draft: Draft, memberId: string): void {
  const member = draft.members[indexOfMember(draft, memberId)]
  if (member.presence === 'removed' && draft.commanderMemberId !== memberId) {
    return
  }
  if (member.seat) {
    releaseSeat(draft, memberId)
  }
  if (member.presence !== 'removed') {
    patchMember(draft, memberId, { presence: 'removed' })
  }
  if (draft.commanderMemberId === memberId) {
    draft.commanderMemberId = null
    draft.commanderChosenByOwner = true
    draft.dirty = true
  }
}

// Naming a commander while the bound one is not active is allowed: the top office is vacant then, and the
// old commander is not seated until it returns.
export function setCommander(draft: Draft, memberId: string | null): void {
  const previous = draft.commanderMemberId
  if (previous === memberId && draft.commanderChosenByOwner) {
    return
  }
  draft.commanderChosenByOwner = true
  draft.dirty = true
  if (previous === memberId) {
    return
  }
  if (memberId !== null) {
    const incoming = draft.members[indexOfMember(draft, memberId)]
    if (incoming.seat) {
      releaseSeat(draft, memberId)
    }
  }
  draft.commanderMemberId = memberId
  if (previous !== null) {
    const outgoing = draft.members[indexOfMember(draft, previous)]
    if (outgoing && outgoing.presence === 'active') {
      seat(draft, previous, lowestFreeSeat(draft))
    }
  }
}
