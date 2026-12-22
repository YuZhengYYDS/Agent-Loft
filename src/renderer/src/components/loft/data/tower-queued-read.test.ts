// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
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
const H: ExecutionHostId = 'runtime:h'
const BUSY: ExecutionHostId[] = ['runtime:r1', 'runtime:r2', 'runtime:r3', 'runtime:r4']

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
  /** Asks for the host's list now; whether bots.list has gone out is `called`. */
  read: (hostId: ExecutionHostId) => void
  /** Answers the host's oldest call that is out, then hands the catalog to the office. */
  answer: (hostId: ExecutionHostId, bots: Bot[]) => Promise<void>
  /** The host went away and came back. */
  cameBack: (hostId: ExecutionHostId) => void
}

/** A window of its own: its own catalog, read tickets, read slots and listing sync, with the office open. */
async function openWindow(bridge: TowerBridge, hosts: ExecutionHostId[]): Promise<Window> {
  vi.resetModules()
  const { callRuntimeRpc } = await import('@/runtime/rpc/calls/runtime-rpc-call')
  const { setBotHostListing } = await import('@/lib/bot-catalog-snapshot')
  const { refreshBotHost } = await import('@/lib/bot-host-refresh')
  const { advanceBotHostGeneration, botHostLinkReadMark } = await import('@/lib/bot-host-link-read')
  const { readTowerBotHosts } = await import('./use-tower-bot-hosts')
  const { createTowerListingSync } = await import('./tower-listing-sync')
  setBotHostListing(
    {
      hosts: [
        { hostId: 'local', state: 'live' },
        ...hosts.map((hostId) => ({ hostId, state: 'live' as const }))
      ],
      updateNeeded: []
    },
    undefined,
    true
  )
  // The mocked module is one for both windows, so the calls of both are told apart by host and order.
  vi.mocked(callRuntimeRpc).mockImplementation((target) => {
    const id = target.kind === 'environment' ? `runtime:${target.environmentId}` : 'local'
    called.push(id)
    return new Promise((resolve) => out.set(id, [...(out.get(id) ?? []), resolve]))
  })
  const sync = createTowerListingSync(bridge, botHostLinkReadMark())
  return {
    read: (hostId) => void refreshBotHost(hostId),
    answer: async (hostId, bots) => {
      out.get(hostId)?.shift()?.({ bots })
      await vi.advanceTimersByTimeAsync(0)
      sync.offer(readTowerBotHosts())
      await vi.advanceTimersByTimeAsync(0)
    },
    cameBack: advanceBotHostGeneration
  }
}

const active = (state: TowerState): string[] =>
  state.members
    .filter((m) => m.presence === 'active' && m.source.hostId === H)
    .map((m) => (m.source.kind === 'bot' ? m.source.botId : ''))
const forH = (sent: TowerBotListing[]): [number, boolean][] =>
  sent.filter((listing) => listing.hostId === H).map((l) => [l.readAt, l.complete])

/** The hosts bots.list was really called for, by either window, in order; and the calls still out. */
let called: string[] = []
let out = new Map<string, ((value: { bots: Bot[] }) => void)[]>()

beforeEach(() => {
  vi.useFakeTimers()
  called = []
  out = new Map()
})
afterEach(() => {
  vi.useRealTimers()
})

/** Window A with its four read slots taken and a read of H waiting since 100; B read H at 200, [b] at 250. */
async function queuedBehindFourSlots(): Promise<{
  a: Window
  state: () => TowerState
  sent: TowerBotListing[]
}> {
  const { bridge, state, sent } = office()
  vi.setSystemTime(50)
  const a = await openWindow(bridge, [...BUSY, H])
  const b = await openWindow(bridge, [H])
  BUSY.forEach(a.read)
  vi.setSystemTime(100)
  a.read(H)
  await vi.advanceTimersByTimeAsync(0)
  // A's read of H has not gone out: its four slots are taken.
  expect(called).toEqual(BUSY)
  vi.setSystemTime(200)
  b.read(H)
  vi.setSystemTime(250)
  await b.answer(H, [B])
  expect(forH(sent)).toEqual([[200, true]])
  expect(active(state())).toEqual(['b'])
  return { a, state, sent }
}

it('stamps a read that waited for a slot with the time it was really sent, so its newer answer is taken', async () => {
  const { a, state, sent } = await queuedBehindFourSlots()
  vi.setSystemTime(300)
  await a.answer('runtime:r1', [])
  expect(called).toEqual([...BUSY, H, H])
  vi.setSystemTime(350)
  await a.answer(H, [B, C])
  expect(forH(sent)).toEqual([
    [200, true],
    [300, true]
  ])
  expect(active(state())).toEqual(['b', 'c'])
  expect(state().listingReadAt[H]).toBe(300)
})

it('drops a read that waited for a slot while its host went away and came back', async () => {
  const { a, state, sent } = await queuedBehindFourSlots()
  a.cameBack(H)
  vi.setSystemTime(300)
  await a.answer('runtime:r1', [])
  vi.setSystemTime(350)
  await a.answer(H, [B, C])
  expect(forH(sent)).toEqual([[200, true]])
  expect(active(state())).toEqual(['b'])
  expect(state().listingReadAt[H]).toBe(200)
})
