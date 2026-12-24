import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { botHostLinkReadMark } from '@/lib/bot-host-link-read'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerState } from '../../../../../shared/tower/tower-state-contract'
import { createTowerListingSync, type TowerListingSync } from './tower-listing-sync'
import {
  NO_TOWER_BOT_HOSTS,
  useTowerBotHosts,
  useTowerBotReads,
  type TowerBotHostsSnapshot
} from './use-tower-bot-hosts'

/** The tower state as the office holds it, and how often the owner asked to read it again. */
export type TowerStateInHand = { state: TowerState | null; retries: number }

type BridgeSyncLease = {
  readonly sync: TowerListingSync
  readonly mountMark: number
  readonly owners: symbol[]
  /** Owners that are an open Pixel Office: while one is mounted, the sync is the owner's. */
  readonly byOwner: Set<symbol>
  readonly listeners: Set<() => void>
}

// One sync owner per bridge across simultaneous mounts (e.g. Office sidebar + open PixelOffice dialog).
const bridgeSyncLeases = new WeakMap<TowerBridge, BridgeSyncLease>()

function acquireBridgeSyncLease(
  bridge: TowerBridge,
  owner: symbol,
  mountMark: number,
  byOwner: boolean
): BridgeSyncLease {
  let lease = bridgeSyncLeases.get(bridge)
  if (!lease) {
    const owned = new Set<symbol>(byOwner ? [owner] : [])
    lease = {
      sync: createTowerListingSync(bridge, mountMark, () => owned.size > 0),
      mountMark,
      owners: [owner],
      byOwner: owned,
      listeners: new Set()
    }
    bridgeSyncLeases.set(bridge, lease)
    return lease
  }
  if (byOwner && !lease.byOwner.has(owner)) {
    lease.byOwner.add(owner)
    // A listing the office held back while no one had it open goes again now.
    lease.sync.retried()
  }
  if (!lease.owners.includes(owner)) {
    lease.owners.push(owner)
    lease.listeners.forEach((listener) => listener())
  }
  return lease
}

function releaseBridgeSyncLease(bridge: TowerBridge, owner: symbol): void {
  const lease = bridgeSyncLeases.get(bridge)
  if (!lease) {
    return
  }
  lease.byOwner.delete(owner)
  const index = lease.owners.indexOf(owner)
  if (index !== -1) {
    lease.owners.splice(index, 1)
  }
  if (lease.owners.length === 0) {
    lease.sync.stop()
    bridgeSyncLeases.delete(bridge)
    return
  }
  lease.listeners.forEach((listener) => listener())
}

function subscribeBridgeSyncOwner(bridge: TowerBridge | null, listener: () => void): () => void {
  const lease = bridge ? bridgeSyncLeases.get(bridge) : undefined
  if (!lease) {
    return () => {}
  }
  lease.listeners.add(listener)
  return () => lease.listeners.delete(listener)
}

function isBridgeSyncOwner(bridge: TowerBridge | null, owner: symbol): boolean {
  if (!bridge) {
    return true
  }
  const lease = bridgeSyncLeases.get(bridge)
  return !lease || lease.owners[0] === owner
}

/**
 * Tells the office about each host's bots as the catalog reads them, once per read, and again when the state
 * in hand shows the office does not hold a complete one. `mountMark` is botHostLinkReadMark at the mount;
 * `byOwner` marks an open Pixel Office.
 * Simultaneous mounts on the same bridge share one TowerListingSync instance.
 */
export function useTowerBotSync(
  bridge: TowerBridge | null,
  snapshot: TowerBotHostsSnapshot,
  mountMark: number,
  { state, retries }: TowerStateInHand,
  ownerOverride?: symbol,
  byOwner = false
): void {
  const [defaultOwner] = useState(() => Symbol('tower-bot-sync'))
  const owner = ownerOverride ?? defaultOwner
  const sync = useRef<TowerListingSync | null>(null)
  useEffect(() => {
    if (!bridge) {
      return undefined
    }
    const lease = acquireBridgeSyncLease(bridge, owner, mountMark, byOwner)
    sync.current = lease.sync
    return () => {
      releaseBridgeSyncLease(bridge, owner)
      sync.current = null
    }
  }, [bridge, mountMark, owner, byOwner])
  // After the effect above, so a new sync hears the state before it is offered a listing.
  useEffect(() => sync.current?.stateChanged(state), [bridge, mountMark, state])
  useEffect(() => sync.current?.offer(snapshot), [bridge, mountMark, snapshot])
  const retriesSeen = useRef(retries)
  useEffect(() => {
    if (retriesSeen.current !== retries) {
      retriesSeen.current = retries
      sync.current?.retried()
    }
  }, [retries])
}

/**
 * The office's side of the bot catalog: what each host lists, one fresh read per online host at the mount,
 * and each read passed on to the office. With the Bots feature off it reads, waits for and sends nothing.
 * Simultaneous mounts on the same bridge share a single read/sync owner so they never send overlapping
 * or duplicate sync-bots.
 */
export function useTowerBots(
  bridge: TowerBridge | null,
  enabled: boolean,
  inHand: TowerStateInHand,
  byOwner = false
): TowerBotHostsSnapshot {
  const [owner] = useState(() => Symbol('tower-bots'))
  // Only a read sent after this is one the office asked for or saw sent.
  const [mountMark] = useState(botHostLinkReadMark)
  const activeBridge = enabled ? bridge : null
  const isOwner = useSyncExternalStore(
    (listener) => subscribeBridgeSyncOwner(activeBridge, listener),
    () => isBridgeSyncOwner(activeBridge, owner),
    () => isBridgeSyncOwner(activeBridge, owner)
  )
  const snapshot = useTowerBotHosts(enabled)
  const canRead = useCallback(() => isBridgeSyncOwner(activeBridge, owner), [activeBridge, owner])
  // Claim sync ownership before useTowerBotReads triggers host reads, so only the single owner reads.
  useTowerBotSync(activeBridge, snapshot, mountMark, inHand, owner, byOwner)
  useTowerBotReads(enabled && isOwner ? snapshot : NO_TOWER_BOT_HOSTS, mountMark, canRead)
  return snapshot
}
