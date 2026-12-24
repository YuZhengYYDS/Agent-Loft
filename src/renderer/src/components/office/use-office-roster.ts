import { useCallback, useMemo, useSyncExternalStore } from 'react'
import { getTowerBridge } from '@/components/loft/data/tower-bridge'
import { isTowerState } from '@/components/loft/data/tower-intent-result'
import { newerTowerState, readTowerStateWithRetries } from '@/components/loft/data/use-tower-state'
import { readBotGroups, subscribeToBotGroupChanges } from '@/lib/bot-group-catalog-snapshot'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { findOfficeManagedGroup } from '../../../../shared/bots/office-group'
import {
  buildOfficeRosterSummary,
  type OfficeRosterSummary
} from '../../../../shared/bots/office-roster'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { TowerBridge } from '../../../../shared/tower/tower-bridge-types'
import type { TowerState } from '../../../../shared/tower/tower-state-contract'

/** Bounded hold for newly added local tower bots so normal ~500 ms group sync never flashes "not in chat", while failed syncs still converge. */
export const OFFICE_ROSTER_SYNC_HOLD_MS = 2_000

const EMPTY_HELD_IDS: ReadonlySet<string> = new Set()

type SharedTowerSnapshot = {
  readonly state: TowerState | null
  readonly heldNotSyncedMemberIds: ReadonlySet<string>
}

const EMPTY_SNAPSHOT: SharedTowerSnapshot = {
  state: null,
  heldNotSyncedMemberIds: EMPTY_HELD_IDS
}

type BridgeStore = {
  snapshot: SharedTowerSnapshot
  activeLocalMemberIds: Set<string>
  lastGroupMemberBotIds: Set<string> | null
  heldUntilByMemberId: Map<string, number>
  timer: ReturnType<typeof setTimeout> | null
  listeners: Set<() => void>
  stopChanges: (() => void) | null
  stopGroupChanges: (() => void) | null
  stopRound: (() => void) | null
}

const bridgeStores = new WeakMap<TowerBridge, BridgeStore>()

function activeLocalBotMemberIds(state: TowerState): Set<string> {
  const ids = new Set<string>()
  for (const member of state.members) {
    if (
      member.presence === 'active' &&
      member.source.kind === 'bot' &&
      member.source.hostId === LOCAL_EXECUTION_HOST_ID
    ) {
      ids.add(member.memberId)
    }
  }
  return ids
}

function buildHeldSet(heldUntilByMemberId: Map<string, number>, now: number): ReadonlySet<string> {
  for (const [memberId, until] of heldUntilByMemberId) {
    if (until <= now) {
      heldUntilByMemberId.delete(memberId)
    }
  }
  return heldUntilByMemberId.size > 0 ? new Set(heldUntilByMemberId.keys()) : EMPTY_HELD_IDS
}

function scheduleHoldExpiry(store: BridgeStore): void {
  if (store.timer !== null) {
    clearTimeout(store.timer)
    store.timer = null
  }
  if (store.heldUntilByMemberId.size === 0 || store.listeners.size === 0) {
    return
  }
  let earliest = Infinity
  for (const until of store.heldUntilByMemberId.values()) {
    if (until < earliest) {
      earliest = until
    }
  }
  const delay = Math.max(0, earliest - Date.now())
  store.timer = setTimeout(() => {
    store.timer = null
    const nextHeld = buildHeldSet(store.heldUntilByMemberId, Date.now())
    store.snapshot = {
      state: store.snapshot.state,
      heldNotSyncedMemberIds: nextHeld
    }
    scheduleHoldExpiry(store)
    store.listeners.forEach((listener) => listener())
  }, delay)
}

function getBridgeStore(bridge: TowerBridge): BridgeStore {
  let store = bridgeStores.get(bridge)
  if (!store) {
    store = {
      snapshot: EMPTY_SNAPSHOT,
      activeLocalMemberIds: new Set(),
      lastGroupMemberBotIds: null,
      heldUntilByMemberId: new Map(),
      timer: null,
      listeners: new Set(),
      stopChanges: null,
      stopGroupChanges: null,
      stopRound: null
    }
    bridgeStores.set(bridge, store)
  }
  return store
}

function readOfficeGroupMemberBotIds(): Set<string> | null {
  const officeGroup = findOfficeManagedGroup(readBotGroups())
  return officeGroup ? new Set(officeGroup.members.map((member) => member.botId)) : null
}

function subscribeBridge(bridge: TowerBridge, listener: () => void): () => void {
  const store = getBridgeStore(bridge)
  const wasEmpty = store.listeners.size === 0
  store.listeners.add(listener)

  if (wasEmpty) {
    store.lastGroupMemberBotIds = readOfficeGroupMemberBotIds()

    const onGroupsChanged = (): void => {
      const nextBotIds = readOfficeGroupMemberBotIds()
      const prevBotIds = store.lastGroupMemberBotIds
      store.lastGroupMemberBotIds = nextBotIds
      const currentState = store.snapshot.state
      if (!prevBotIds || !nextBotIds || !currentState) {
        return
      }
      const now = Date.now()
      let addedHold = false
      for (const member of currentState.members) {
        if (
          member.presence === 'active' &&
          member.source.kind === 'bot' &&
          member.source.hostId === LOCAL_EXECUTION_HOST_ID &&
          prevBotIds.has(member.source.botId) &&
          !nextBotIds.has(member.source.botId)
        ) {
          // Group dropped a deleted local bot milliseconds before tower:sync-bots retires it.
          store.heldUntilByMemberId.set(member.memberId, now + OFFICE_ROSTER_SYNC_HOLD_MS)
          addedHold = true
        }
      }
      if (addedHold) {
        store.snapshot = {
          state: currentState,
          heldNotSyncedMemberIds: buildHeldSet(store.heldUntilByMemberId, now)
        }
        scheduleHoldExpiry(store)
        store.listeners.forEach((notify) => notify())
      }
    }

    const take = (incoming: unknown): void => {
      if (!isTowerState(incoming)) {
        return
      }
      const prevState = store.snapshot.state
      const nextState = newerTowerState(prevState, incoming)
      if (nextState === prevState) {
        return
      }
      const now = Date.now()
      const nextActiveLocalIds = activeLocalBotMemberIds(nextState)
      if (prevState !== null) {
        for (const memberId of nextActiveLocalIds) {
          if (!store.activeLocalMemberIds.has(memberId)) {
            store.heldUntilByMemberId.set(memberId, now + OFFICE_ROSTER_SYNC_HOLD_MS)
          }
        }
      }
      for (const memberId of store.heldUntilByMemberId.keys()) {
        if (!nextActiveLocalIds.has(memberId)) {
          store.heldUntilByMemberId.delete(memberId)
        }
      }
      store.activeLocalMemberIds = nextActiveLocalIds
      store.snapshot = {
        state: nextState,
        heldNotSyncedMemberIds: buildHeldSet(store.heldUntilByMemberId, now)
      }
      scheduleHoldExpiry(store)
      store.listeners.forEach((notify) => notify())
    }

    store.stopGroupChanges = subscribeToBotGroupChanges(onGroupsChanged)
    store.stopChanges = bridge.onChanged(take)
    store.stopRound = readTowerStateWithRetries(bridge, take, () => {})
    scheduleHoldExpiry(store)
  }

  return () => {
    store.listeners.delete(listener)
    if (store.listeners.size === 0) {
      store.stopGroupChanges?.()
      store.stopGroupChanges = null
      store.stopChanges?.()
      store.stopChanges = null
      store.stopRound?.()
      store.stopRound = null
      if (store.timer !== null) {
        clearTimeout(store.timer)
        store.timer = null
      }
    }
  }
}

const NOOP_UNSUBSCRIBE = (): void => {}
const SUBSCRIBE_NULL = (): (() => void) => NOOP_UNSUBSCRIBE
const SNAPSHOT_NULL = (): SharedTowerSnapshot => EMPTY_SNAPSHOT

/**
 * Shared Office roster snapshot for SidebarOfficeSection, OfficeChatHeader, and LockedOfficeReplyPicker:
 * keeps tower state synchronized across mounts without tab-switch flashes and holds newly added local
 * bots for a short bounded window while group sync catches up.
 */
export function useOfficeRoster(
  group: Pick<BotGroup, 'hostId' | 'members' | 'remoteMembers' | 'replyMode'>,
  bots: readonly Bot[]
): {
  readonly roster: OfficeRosterSummary
  readonly towerState: TowerState | null
}
export function useOfficeRoster(
  group: Pick<BotGroup, 'hostId' | 'members' | 'remoteMembers' | 'replyMode'> | null,
  bots: readonly Bot[]
): {
  readonly roster: OfficeRosterSummary | null
  readonly towerState: TowerState | null
}
export function useOfficeRoster(
  group: Pick<BotGroup, 'hostId' | 'members' | 'remoteMembers' | 'replyMode'> | null,
  bots: readonly Bot[]
): {
  readonly roster: OfficeRosterSummary | null
  readonly towerState: TowerState | null
} {
  const bridge = getTowerBridge()
  const subscribe = useCallback(
    (listener: () => void) => (bridge ? subscribeBridge(bridge, listener) : SUBSCRIBE_NULL()),
    [bridge]
  )
  const getSnapshot = useCallback(
    () => (bridge ? getBridgeStore(bridge).snapshot : SNAPSHOT_NULL()),
    [bridge]
  )
  const shared = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const roster = useMemo(
    () =>
      group
        ? buildOfficeRosterSummary(group, bots, shared.state, {
            heldNotSyncedMemberIds: shared.heldNotSyncedMemberIds
          })
        : null,
    [group, bots, shared.state, shared.heldNotSyncedMemberIds]
  )
  return { roster, towerState: shared.state }
}
