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

function snapshot(bots: Bot[], answeredAt: number, readSent: number): TowerBotHostsSnapshot {
  const host: TowerBotHost = {
    hostId: 'runtime:r',
    state: 'live',
    listed: true,
    answered: true,
    answeredAt,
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

  it('retires no one when a read sent before the mount lands after the fresh one', () => {
    setBotHostListing(
      { hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] },
      undefined,
      true
    )
    const answer = { threadReplies: false, webhooks: undefined }
    const { bridge, state, sent } = office()
    const old = sendBotHostLinkRead('local')
    const sync = createTowerListingSync(bridge, botHostLinkReadMark()).offer
    const fresh = sendBotHostLinkRead('local')
    publishBots([B, C], answer, 'local')
    noteBotHostLinkRead('local', true, fresh)
    sync(readTowerBotHosts())
    expect(activeIds(state())).toEqual(['b', 'c'])
    publishBots([B], answer, 'local')
    noteBotHostLinkRead('local', true, old)
    sync(readTowerBotHosts())
    expect(sent.map((i) => i.type === 'sync-bots' && i.listing.complete)).toEqual([true, false])
    expect(activeIds(state())).toEqual(['b', 'c'])
  })
})
