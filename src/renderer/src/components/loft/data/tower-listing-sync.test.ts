import { describe, expect, it } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type {
  TowerBotListing,
  TowerIntent,
  TowerState
} from '../../../../../shared/tower/tower-state-contract'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { publishBots, setBotHostListing } from '@/lib/bot-catalog-snapshot'
import {
  botHostLinkReadMark,
  noteBotHostLinkRead,
  sendBotHostLinkRead
} from '@/lib/bot-host-link-read'
import type { TowerBotHost } from './tower-bot-listings'
import { readTowerBotHosts } from './use-tower-bot-hosts'
import { createTowerListingSync } from './tower-listing-sync'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

const bot = (id: string, createdAt: number): Bot =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the listing reads only id, name and createdAt.
  ({ id, name: id, createdAt }) as Bot
const B = bot('b', 1)
const C = bot('c', 2)

function snapshot(bots: Bot[], readSentAt: number, readSent: number): TowerBotHostsSnapshot {
  const host: TowerBotHost = {
    hostId: 'runtime:r',
    state: 'live',
    listed: true,
    answered: true,
    readSentAt,
    readSent,
    failed: false,
    bots
  }
  return { hydrated: true, hosts: [host] }
}

/** The main process: the real reducer behind the bridge, with the window's own applies in order. */
function office(): { bridge: TowerBridge; state: () => TowerState; sent: TowerIntent[] } {
  let state = emptyTowerState()
  const sent: TowerIntent[] = []
  let n = 0
  const bridge: TowerBridge = {
    apply: (intent) => {
      sent.push(intent)
      const out = applyTowerIntent(state, intent, { now: 1, newId: () => `m${++n}` })
      state = out.state
      return Promise.resolve(out)
    },
    getState: () => Promise.resolve(state),
    onChanged: () => () => {},
    onCollabEvent: () => () => {}
  }
  return { bridge, state: () => state, sent }
}

const listing = (readAt: number, bots: Bot[]): TowerBotListing => ({
  hostId: 'runtime:r',
  complete: true,
  readAt,
  bots: bots.map((b) => ({ botId: b.id, name: b.name, createdAt: b.createdAt }))
})

const activeIds = (state: TowerState): string[] =>
  state.members
    .filter((m) => m.presence === 'active')
    .map((m) => (m.source.kind === 'bot' ? m.source.botId : ''))

describe('listing sync with the real reducer', () => {
  it('applies a newer read of the same names, so a late older listing from another window is ignored', async () => {
    const { bridge, state, sent } = office()
    const sync = createTowerListingSync(bridge, 0).offer
    sync(snapshot([B, C], 230, 1))
    expect(state().listingReadAt).toEqual({ 'runtime:r': 230 })
    sync(snapshot([B, C], 300, 2))
    expect(state().listingReadAt).toEqual({ 'runtime:r': 300 })
    const revision = state().revision
    // Another window's late [b] read at 250.
    await bridge.apply({ type: 'sync-bots', listing: listing(250, [B]) })
    expect(state().revision).toBe(revision)
    expect(activeIds(state())).toEqual(['b', 'c'])
    sync(snapshot([B, C], 305, 3))
    expect(state().listingReadAt).toEqual({ 'runtime:r': 305 })
    expect(sent.filter((i) => i.type === 'sync-bots').length).toBe(4)
  })

  it('sends one apply for the same read rendered twice', () => {
    const { bridge, sent } = office()
    const sync = createTowerListingSync(bridge, 0).offer
    sync(snapshot([B, C], 230, 1))
    sync(snapshot([B, C], 230, 1))
    expect(sent.length).toBe(1)
  })

  it('does not call an answer complete when this window mounted after it, in the same millisecond', () => {
    const { bridge, sent } = office()
    const sync = createTowerListingSync(bridge, 1).offer
    sync(snapshot([B], 100, 1))
    const first = sent[0]
    expect(first.type === 'sync-bots' && first.listing.complete).toBe(false)
    sync(snapshot([B, C], 101, 2))
    const second = sent[1]
    expect(second.type === 'sync-bots' && second.listing.complete).toBe(true)
  })

  it('never retires a bot another window added, on a remount before a new answer', () => {
    const { bridge, state } = office()
    // Another window applied the complete [b, c] at 230; this one read [b] at 200 and remounts.
    void bridge.apply({ type: 'sync-bots', listing: listing(230, [B, C]) })
    const sync = createTowerListingSync(bridge, 1).offer
    sync(snapshot([B], 200, 1))
    expect(activeIds(state())).toEqual(['b', 'c'])
  })

  it('sends a newer read of the same names and never a remounted read again', async () => {
    const { bridge, sent } = office()
    createTowerListingSync(bridge, 0).offer(snapshot([B], 240, 1))
    await new Promise((resolve) => setTimeout(resolve, 0))
    // A remount shows the cached list read at 240 again, and later a real answer at 245.
    const remounted = createTowerListingSync(bridge, 1).offer
    remounted(snapshot([B], 240, 1))
    expect(sent.length).toBe(1)
    remounted(snapshot([B], 245, 2))
    expect(sent.length).toBe(2)
  })

  it('does not retire a bot on the first answer before the directory is ready, then retires it once, complete, with that read time', () => {
    setBotHostListing({
      hosts: [
        { hostId: 'local', state: 'live' },
        { hostId: 'runtime:s', state: 'live' }
      ],
      updateNeeded: []
    })
    const { bridge, state, sent } = office()
    void bridge.apply({
      type: 'sync-bots',
      listing: { ...listing(50, [B, C]), hostId: 'runtime:s' }
    })
    const sync = createTowerListingSync(bridge, botHostLinkReadMark()).offer
    const ticket = sendBotHostLinkRead('runtime:s')
    publishBots([B], { threadReplies: false, webhooks: undefined }, 'runtime:s')
    noteBotHostLinkRead('runtime:s', true, ticket)
    sync(readTowerBotHosts())
    expect(sent.length).toBe(1)
    expect(activeIds(state())).toEqual(['b', 'c'])
    setBotHostListing(
      {
        hosts: [
          { hostId: 'local', state: 'live' },
          { hostId: 'runtime:s', state: 'live' }
        ],
        updateNeeded: []
      },
      undefined,
      true
    )
    sync(readTowerBotHosts())
    expect(sent.length).toBe(2)
    expect(activeIds(state())).toEqual(['b'])
    sync(readTowerBotHosts())
    expect(sent.length).toBe(2)
  })

  it('drops a read sent earlier that lands after a later one, whether it was sent before the mount or after', () => {
    setBotHostListing(
      { hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] },
      undefined,
      true
    )
    const answer = { threadReplies: false, webhooks: undefined }
    const { bridge, state, sent } = office()
    const beforeMount = sendBotHostLinkRead('local')
    const sync = createTowerListingSync(bridge, botHostLinkReadMark()).offer
    const earlier = sendBotHostLinkRead('local')
    const later = sendBotHostLinkRead('local')
    publishBots([B, C], answer, 'local')
    noteBotHostLinkRead('local', true, later)
    sync(readTowerBotHosts())
    expect(activeIds(state())).toEqual(['b', 'c'])
    for (const late of [earlier, beforeMount]) {
      publishBots([B], answer, 'local')
      noteBotHostLinkRead('local', true, late)
      sync(readTowerBotHosts())
    }
    expect(sent.map((i) => i.type === 'sync-bots' && i.listing.readAt)).toEqual([later.sentAt])
    expect(activeIds(state())).toEqual(['b', 'c'])
  })
})

describe('a complete listing the office does not take', () => {
  /** The real reducer, refusing every sync-bots while `refused`; other intents go through and broadcast. */
  function strictOffice(): {
    bridge: TowerBridge
    state: () => TowerState
    listings: () => number
    refuse: (value: boolean) => void
  } {
    const inner = office()
    let refused = true
    let listings = 0
    const bridge: TowerBridge = {
      ...inner.bridge,
      apply: (intent) => {
        if (intent.type === 'sync-bots') {
          listings += 1
          if (refused) {
            return Promise.reject(new Error('refused'))
          }
        }
        return inner.bridge.apply(intent)
      }
    }
    return { bridge, state: inner.state, listings: () => listings, refuse: (v) => (refused = v) }
  }
  const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

  it('is sent at most four times however many unrelated changes are broadcast, and starts over only for a readable state, a retry or a newer listing', async () => {
    const { bridge, state, listings, refuse } = strictOffice()
    await bridge.apply({ type: 'add-bot', requestId: 'q1', hostId: 'h9', botId: 'x', name: 'X' })
    const sync = createTowerListingSync(bridge, 0)
    sync.stateChanged(state())
    sync.offer(snapshot([B, C], 230, 1))
    await tick()
    expect(listings()).toBe(1)
    for (const [index, total] of [2, 3, 4, 4, 4].entries()) {
      await bridge.apply({
        type: 'set-role',
        requestId: `role-${index}`,
        memberId: 'm1',
        role: `Role ${index}`
      })
      sync.stateChanged(state())
      await tick()
      expect(listings()).toBe(total)
    }
    // The same state again is no change.
    sync.stateChanged(state())
    await tick()
    expect(listings()).toBe(4)

    sync.stateChanged(null)
    sync.stateChanged(state())
    await tick()
    expect(listings()).toBe(5)
    sync.retried()
    await tick()
    expect(listings()).toBe(6)
    sync.offer(snapshot([B, C], 240, 2))
    await tick()
    expect(listings()).toBe(7)
    expect(activeIds(state())).toEqual(['x'])

    refuse(false)
    sync.retried()
    await tick()
    expect(listings()).toBe(8)
    expect(activeIds(state())).toEqual(['x', 'b', 'c'])
    expect(state().listingReadAt).toEqual({ 'runtime:r': 240 })
    // Taken: neither a broadcast nor a retry sends it again.
    sync.stateChanged(state())
    sync.retried()
    await tick()
    expect(listings()).toBe(8)
  })
})

describe('simultaneous mounts on the same bridge', () => {
  it('never sends overlapping or duplicate sync-bots when two mounts offer the same read while in flight', async () => {
    let state = emptyTowerState()
    let inFlight = 0
    let maxConcurrent = 0
    const sent: TowerBotListing[] = []
    let finishFirst: (() => void) | null = null
    let n = 0
    const bridge: TowerBridge = {
      apply: (intent) => {
        const out = applyTowerIntent(state, intent, { now: 1, newId: () => `m${++n}` })
        state = out.state
        if (intent.type !== 'sync-bots') {
          return Promise.resolve(out)
        }
        inFlight += 1
        maxConcurrent = Math.max(maxConcurrent, inFlight)
        sent.push(intent.listing)
        return new Promise((resolve) => {
          const done = (): void => {
            inFlight -= 1
            resolve(out)
          }
          if (!finishFirst) {
            finishFirst = done
          } else {
            done()
          }
        })
      },
      getState: () => Promise.resolve(state),
      onChanged: () => () => {},
      onCollabEvent: () => () => {}
    }

    const sidebarMount = createTowerListingSync(bridge, 0)
    const dialogMount = createTowerListingSync(bridge, 0)

    // Both mounts hear the same read while the first apply is still pending.
    sidebarMount.offer(snapshot([B, C], 500, 1))
    dialogMount.offer(snapshot([B, C], 500, 1))
    expect(sent).toHaveLength(1)
    expect(maxConcurrent).toBe(1)

    // A newer read arriving on the second mount while the first is still pending waits, never overlaps.
    dialogMount.offer(snapshot([B], 600, 2))
    expect(sent).toHaveLength(1)
    expect(maxConcurrent).toBe(1)

    finishFirst!()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(maxConcurrent).toBe(1)
    expect(sent.map((l) => l.readAt)).toEqual([500, 600])
  })
})
