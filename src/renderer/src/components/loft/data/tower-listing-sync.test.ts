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
import type { TowerBotHost } from './tower-bot-listings'
import { readTowerBotHosts } from './use-tower-bot-hosts'
import { createTowerListingSync, towerMountedCounts } from './tower-listing-sync'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

const bot = (id: string, createdAt: number): Bot =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the listing reads only id, name and createdAt.
  ({ id, name: id, createdAt }) as Bot
const B = bot('b', 1)
const C = bot('c', 2)

function snapshot(bots: Bot[], answeredAt: number, answerCount: number): TowerBotHostsSnapshot {
  const host: TowerBotHost = {
    hostId: 'runtime:r',
    state: 'live',
    listed: true,
    answered: true,
    answeredAt,
    answerCount,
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
    const sync = createTowerListingSync(bridge, new Map())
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
    const sync = createTowerListingSync(bridge, new Map())
    sync(snapshot([B, C], 230, 1))
    sync(snapshot([B, C], 230, 1))
    expect(sent.length).toBe(1)
  })

  it('does not call an answer complete when this window mounted after it, in the same millisecond', () => {
    const { bridge, sent } = office()
    const mounted = towerMountedCounts(snapshot([B], 100, 1))
    const sync = createTowerListingSync(bridge, mounted)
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
    const sync = createTowerListingSync(bridge, towerMountedCounts(snapshot([B], 200, 1)))
    sync(snapshot([B], 200, 1))
    expect(activeIds(state())).toEqual(['b', 'c'])
  })

  it('sends a newer read of the same names and never a remounted read again', () => {
    const { bridge, sent } = office()
    const mounted = towerMountedCounts(snapshot([B], 240, 1))
    createTowerListingSync(bridge, new Map())(snapshot([B], 240, 1))
    // A remount shows the cached list read at 240 again, and later a real answer at 245.
    const remounted = createTowerListingSync(bridge, mounted)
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
    const sync = createTowerListingSync(bridge, towerMountedCounts(readTowerBotHosts()))
    publishBots([B], { threadReplies: false, webhooks: undefined }, 'runtime:s')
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
})
