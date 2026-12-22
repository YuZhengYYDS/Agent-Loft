// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerBotListing, TowerState } from '../../../../../shared/tower/tower-state-contract'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import type * as RuntimeRpcCall from '@/runtime/rpc/calls/runtime-rpc-call'

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (original) => ({
  ...(await original<typeof RuntimeRpcCall>()),
  callRuntimeRpc: vi.fn()
}))

const bot = (id: string, createdAt: number): Bot =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the listing reads only id, name and createdAt.
  ({ id, name: id, createdAt }) as Bot
const B = bot('b', 1)
const C = bot('c', 2)

/** The one main process both windows talk to: the real reducer. */
function office(): { bridge: TowerBridge; state: () => TowerState; sent: TowerBotListing[] } {
  let state = emptyTowerState()
  const sent: TowerBotListing[] = []
  let n = 0
  const bridge: TowerBridge = {
    apply: (intent) => {
      if (intent.type === 'sync-bots') {
        sent.push(intent.listing)
      }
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

type Window = {
  /** Sends a read of this computer's bots now; the returned answer lands it. */
  read: () => (bots: Bot[]) => Promise<void>
}

/** A window of its own: its own bot catalog, read tickets and listing sync, with the office already open. */
async function openWindow(bridge: TowerBridge): Promise<Window> {
  vi.resetModules()
  const { callRuntimeRpc } = await import('@/runtime/rpc/calls/runtime-rpc-call')
  const { setBotHostListing } = await import('@/lib/bot-catalog-snapshot')
  const { refreshBotHost } = await import('@/lib/bot-host-refresh')
  const { botHostLinkReadMark } = await import('@/lib/bot-host-link-read')
  const { readTowerBotHosts } = await import('./use-tower-bot-hosts')
  const { createTowerListingSync } = await import('./tower-listing-sync')
  setBotHostListing(
    { hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] },
    undefined,
    true
  )
  const sync = createTowerListingSync(bridge, botHostLinkReadMark())
  return {
    read: () => {
      let answer: (value: { bots: Bot[] }) => void = () => {}
      vi.mocked(callRuntimeRpc).mockImplementationOnce(
        () => new Promise((resolve) => (answer = resolve))
      )
      const landed = refreshBotHost('local')
      return async (bots) => {
        answer({ bots })
        await landed
        sync.offer(readTowerBotHosts())
        await vi.advanceTimersByTimeAsync(0)
      }
    }
  }
}

const active = (state: TowerState): string[] =>
  state.members
    .filter((m) => m.presence === 'active')
    .map((m) => (m.source.kind === 'bot' ? m.source.botId : ''))

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
})

async function twoReads(): Promise<{
  state: () => TowerState
  sent: TowerBotListing[]
  answerA: (bots: Bot[]) => Promise<void>
  answerB: (bots: Bot[]) => Promise<void>
}> {
  const { bridge, state, sent } = office()
  vi.setSystemTime(50)
  const a = await openWindow(bridge)
  const b = await openWindow(bridge)
  // A reads at 100, before c exists; B reads at 200, after.
  vi.setSystemTime(100)
  const answerA = a.read()
  vi.setSystemTime(200)
  const answerB = b.read()
  return { state, sent, answerA, answerB }
}

it('stamps each listing with the time its read was sent, so the later read wins when its answer arrives first', async () => {
  const { state, sent, answerA, answerB } = await twoReads()
  vi.setSystemTime(300)
  await answerB([B, C])
  vi.setSystemTime(400)
  await answerA([B])
  expect(sent.map((listing) => [listing.readAt, listing.complete])).toEqual([
    [200, true],
    [100, true]
  ])
  expect(active(state())).toEqual(['b', 'c'])
  expect(state().listingReadAt).toEqual({ local: 200 })
})

it('ends the same when the earlier read answers first', async () => {
  const { state, sent, answerA, answerB } = await twoReads()
  vi.setSystemTime(300)
  await answerA([B])
  expect(active(state())).toEqual(['b'])
  vi.setSystemTime(400)
  await answerB([B, C])
  expect(sent.map((listing) => [listing.readAt, listing.complete])).toEqual([
    [100, true],
    [200, true]
  ])
  expect(active(state())).toEqual(['b', 'c'])
  expect(state().listingReadAt).toEqual({ local: 200 })
})
