import type { TowerIntent, TowerSessionSource } from './tower-state-contract'
import {
  addMember,
  findBot,
  indexOfMember,
  lowestFreeSeat,
  patchMember,
  releaseSeat,
  restoreMember,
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
        profile: null,
        requestId: null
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
  const byRequest = draft.members.find((m) => m.requestId === intent.requestId)
  if (byRequest) {
    return byRequest.memberId
  }
  const keys = new Set(intent.source.sessionKeys)
  const bound = draft.members.find(
    (m) =>
      m.presence === 'active' &&
      m.source.kind === 'session' &&
      m.source.sessionKeys.some((key) => keys.has(key))
  )
  if (bound) {
    return bound.memberId
  }
  const { hostId, worktreeId } = intent.source
  const returning = draft.members.find(
    (m) =>
      m.presence === 'removed' &&
      m.source.kind === 'session' &&
      m.source.hostId === hostId &&
      m.source.worktreeId === worktreeId &&
      m.source.sessionKeys.some((key) => keys.has(key))
  )
  const previous = returning?.source
  if (returning && previous?.kind === 'session') {
    const held = new Set(
      draft.members.flatMap((m) =>
        m.presence === 'active' && m.source.kind === 'session' ? m.source.sessionKeys : []
      )
    )
    const sessionKeys = [...new Set([...previous.sessionKeys, ...keys])].filter(
      (key) => !held.has(key)
    )
    patchMember(draft, returning.memberId, {
      source: { ...previous, sessionKeys },
      profile: { ...intent.profile },
      roleOverride: intent.role,
      requestId: intent.requestId
    })
    restoreMember(draft, returning.memberId, intent.profile.name, intent.seat)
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
      profile: { ...intent.profile },
      requestId: intent.requestId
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
