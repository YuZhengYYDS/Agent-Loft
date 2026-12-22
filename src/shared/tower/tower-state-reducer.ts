import { planTowerFloors, planTowerFloorsFromMembers } from './tower-floor-plan'
import { TOWER_ACCEPTED_REQUEST_LIMIT, TOWER_SESSION_KEY_WRITE_LIMIT } from './tower-limits'
import {
  TOWER_SCHEMA_VERSION,
  TOWER_SEATS_PER_FLOOR,
  type TowerIntent,
  type TowerIntentError,
  type TowerIntentResult,
  type TowerMemberRecord,
  type TowerSeatRef,
  type TowerState
} from './tower-state-contract'
import {
  patchMember,
  sameSeat,
  seat,
  seatIsFree,
  stripKeyFromRemoved,
  type Draft,
  type Env
} from './tower-draft'
import { addBot, addSession, removeMember, setCommander } from './tower-member-intents'
import { validateTowerIntent } from './tower-intent-validation'
import { syncBots } from './tower-sync-bots'

export function emptyTowerState(): TowerState {
  return {
    schemaVersion: TOWER_SCHEMA_VERSION,
    revision: 0,
    nextEmployeeNo: 1,
    commanderMemberId: null,
    commanderSince: null,
    commanderChosenByOwner: false,
    members: [],
    acceptedRequests: [],
    listingReadAt: {}
  }
}

function fail(state: TowerState, error: TowerIntentError): TowerIntentResult {
  return { state, changed: false, memberId: null, addedFloor: false, error }
}

function unchanged(state: TowerState, memberId: string | null): TowerIntentResult {
  return { state, changed: false, memberId, addedFloor: false, error: null }
}

/** A term starts when a commander is bound, and when the owner names one whose start was never recorded. */
function commanderSince(
  state: TowerState,
  commanderMemberId: string | null,
  intent: TowerIntent,
  now: number
): number | null {
  if (commanderMemberId === null) {
    return null
  }
  const named = intent.type === 'set-commander' && state.commanderSince === null
  return commanderMemberId !== state.commanderMemberId || named ? now : state.commanderSince
}

function checkSeatRef(ref: TowerSeatRef): boolean {
  return (
    Number.isInteger(ref.floor) &&
    ref.floor >= 1 &&
    Number.isInteger(ref.seat) &&
    ref.seat >= 0 &&
    ref.seat < TOWER_SEATS_PER_FLOOR
  )
}

export function applyTowerIntent(
  state: TowerState,
  rawIntent: TowerIntent,
  env: Env
): TowerIntentResult {
  const intent = validateTowerIntent(rawIntent)
  if (!intent) {
    return fail(state, 'invalid')
  }
  if (intent.type === 'sync-bots') {
    const seenAt = Object.hasOwn(state.listingReadAt, intent.listing.hostId)
      ? state.listingReadAt[intent.listing.hostId]
      : null
    if (seenAt !== null && intent.listing.readAt <= seenAt) {
      return unchanged(state, null)
    }
  } else {
    const accepted = state.acceptedRequests.find((r) => r.requestId === intent.requestId)
    if (accepted) {
      return unchanged(state, accepted.memberId)
    }
  }
  const draft: Draft = {
    members: [...state.members],
    nextEmployeeNo: state.nextEmployeeNo,
    commanderMemberId: state.commanderMemberId,
    commanderChosenByOwner: state.commanderChosenByOwner,
    dirty: false
  }
  const find = (memberId: string): TowerMemberRecord | undefined =>
    draft.members.find((m) => m.memberId === memberId)
  let memberId: string | null = null

  switch (intent.type) {
    case 'sync-bots':
      syncBots(draft, env, intent.listing)
      // A complete list is recorded even when it changes no one; an incomplete one only when it renamed someone.
      draft.dirty ||= intent.listing.complete
      break
    case 'add-bot':
      if (!intent.hostId || !intent.botId) {
        return fail(state, 'invalid')
      }
      memberId = addBot(draft, env, intent)
      break
    case 'add-session':
      if (!intent.requestId || intent.source.kind !== 'session') {
        return fail(state, 'invalid')
      }
      memberId = addSession(draft, env, intent)
      break
    case 'remove': {
      if (!find(intent.memberId)) {
        return fail(state, 'unknown-member')
      }
      memberId = intent.memberId
      removeMember(draft, memberId)
      break
    }
    case 'set-commander': {
      if (intent.memberId !== null) {
        const target = find(intent.memberId)
        if (!target) {
          return fail(state, 'unknown-member')
        }
        if (target.presence !== 'active') {
          return fail(state, 'invalid')
        }
      }
      memberId = intent.memberId
      setCommander(draft, intent.memberId)
      break
    }
    case 'set-role': {
      const target = find(intent.memberId)
      if (!target) {
        return fail(state, 'unknown-member')
      }
      memberId = intent.memberId
      const role = intent.role?.trim() || null
      if (target.roleOverride !== role) {
        patchMember(draft, memberId, { roleOverride: role })
      }
      break
    }
    case 'set-profile': {
      const target = find(intent.memberId)
      if (!target) {
        return fail(state, 'unknown-member')
      }
      if (target.source.kind !== 'session' || !target.profile) {
        return fail(state, 'invalid')
      }
      memberId = intent.memberId
      const profile = { ...target.profile }
      for (const key of ['name', 'avatar', 'avatarColor', 'avatarOutfit'] as const) {
        if (intent.profile[key] !== undefined) {
          Object.assign(profile, { [key]: intent.profile[key] })
        }
      }
      if (profile.name !== target.profile.name && !profile.name.trim()) {
        return fail(state, 'invalid')
      }
      if (
        (['name', 'avatar', 'avatarColor', 'avatarOutfit'] as const).some(
          (key) => profile[key] !== target.profile![key]
        )
      ) {
        patchMember(draft, memberId, { profile, lastKnownName: profile.name })
      }
      break
    }
    case 'move-seat': {
      const target = find(intent.memberId)
      if (!target) {
        return fail(state, 'unknown-member')
      }
      if (target.presence !== 'active' || draft.commanderMemberId === target.memberId) {
        return fail(state, 'invalid')
      }
      const { regularFloors } = planTowerFloorsFromMembers(draft.members, draft.commanderMemberId)
      if (!checkSeatRef(intent.seat) || intent.seat.floor > regularFloors) {
        return fail(state, 'no-such-seat')
      }
      memberId = intent.memberId
      if (sameSeat(target.seat, intent.seat)) {
        break
      }
      if (!seatIsFree(draft, intent.seat)) {
        return fail(state, 'seat-taken')
      }
      seat(draft, memberId, intent.seat)
      break
    }
    case 'bind-session':
    case 'unbind-session': {
      const target = find(intent.memberId)
      if (!target) {
        return fail(state, 'unknown-member')
      }
      if (target.source.kind !== 'session' || !intent.sessionKey) {
        return fail(state, 'invalid')
      }
      memberId = intent.memberId
      const keys = target.source.sessionKeys
      const has = keys.includes(intent.sessionKey)
      if (intent.type === 'bind-session') {
        const taken = draft.members.some(
          (m) =>
            m.memberId !== target.memberId &&
            m.presence === 'active' &&
            m.source.kind === 'session' &&
            m.source.hostId === target.source.hostId &&
            m.source.sessionKeys.includes(intent.sessionKey)
        )
        // Before anything changes: a refused bind takes no key from a removed member and is not remembered.
        if (taken || (!has && keys.length >= TOWER_SESSION_KEY_WRITE_LIMIT)) {
          return fail(state, 'invalid')
        }
        if (!has) {
          patchMember(draft, memberId, {
            source: { ...target.source, sessionKeys: [...keys, intent.sessionKey] }
          })
          stripKeyFromRemoved(draft, target.source.hostId, intent.sessionKey, memberId)
        }
      } else if (has) {
        patchMember(draft, memberId, {
          source: { ...target.source, sessionKeys: keys.filter((k) => k !== intent.sessionKey) }
        })
      }
      break
    }
  }

  const recorded =
    intent.type === 'sync-bots'
      ? state.acceptedRequests
      : [...state.acceptedRequests, { requestId: intent.requestId, memberId }].slice(
          -TOWER_ACCEPTED_REQUEST_LIMIT
        )
  if (!draft.dirty && intent.type === 'sync-bots') {
    return unchanged(state, memberId)
  }
  return {
    state: {
      ...state,
      acceptedRequests: recorded,
      listingReadAt:
        intent.type === 'sync-bots'
          ? { ...state.listingReadAt, [intent.listing.hostId]: intent.listing.readAt }
          : state.listingReadAt,
      revision: state.revision + 1,
      nextEmployeeNo: draft.nextEmployeeNo,
      commanderMemberId: draft.commanderMemberId,
      commanderSince: commanderSince(state, draft.commanderMemberId, intent, env.now),
      commanderChosenByOwner: draft.commanderChosenByOwner,
      members: draft.members
    },
    changed: true,
    memberId,
    addedFloor:
      planTowerFloorsFromMembers(draft.members, draft.commanderMemberId).regularFloors >
      planTowerFloors(state).regularFloors,
    error: null
  }
}
