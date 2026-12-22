// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type {
  TowerBotListing,
  TowerIntent,
  TowerState
} from '../../../../../shared/tower/tower-state-contract'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { subscribeToBotCatalog } from '@/lib/bot-catalog'
import { setBotHostListing, type BotHostListing } from '@/lib/bot-catalog-snapshot'
import { refreshBotHost } from '@/lib/bot-host-refresh'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type * as RuntimeRpcCall from '@/runtime/rpc/calls/runtime-rpc-call'
import { towerBotHostsSettled } from './tower-bot-listings'
import { useTowerBots } from './use-tower-bot-sync'
import { useTowerState, type TowerStateRead } from './use-tower-state'
import type { TowerBotHostsSnapshot } from './use-tower-bot-hosts'

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (original) => ({
  ...(await original<typeof RuntimeRpcCall>()),
  callRuntimeRpc: vi.fn()
}))

const rpc = vi.mocked(callRuntimeRpc)
const NO_STATE = { state: null, retries: 0 }

const bot = (id: string, createdAt: number, name = id): Bot =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the listing reads only id, name and createdAt.
  ({ id, name, createdAt }) as Bot

const ORDINARY = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => bot(`o${n}`, n))
const FABLE = bot('fable', 5.5, 'Fable 5.2')
const TWELVE: Bot[] = [...ORDINARY, FABLE]
const SIX: Bot[] = [...ORDINARY.slice(0, 5), FABLE]

/** The main process: the real reducer behind the bridge, which refuses everything while `refused`. */
function office(): {
  bridge: TowerBridge
  state: () => TowerState
  sent: TowerBotListing[]
  stateReads: () => number
  refuse: (refused: boolean) => void
  hang: (hanging: boolean) => void
} {
  let state = emptyTowerState()
  const sent: TowerBotListing[] = []
  let n = 0
  let refused = false
  let hanging = false
  let stateReads = 0
  let changed: (state: TowerState) => void = () => {}
  const bridge: TowerBridge = {
    apply: (intent) => {
      if (intent.type === 'sync-bots') {
        sent.push(intent.listing)
      }
      if (refused) {
        return Promise.reject(new Error('EACCES: tower-state.json'))
      }
      const out = applyTowerIntent(state, intent, { now: 1, newId: () => `m${++n}` })
      state = out.state
      if (out.changed) {
        changed(state)
      }
      return Promise.resolve(out)
    },
    getState: () => {
      stateReads += 1
      if (hanging) {
        return new Promise(() => {})
      }
      return refused
        ? Promise.reject(new Error('EACCES: tower-state.json'))
        : Promise.resolve(state)
    },
    onChanged: (listener) => {
      changed = listener
      return () => {}
    },
    onCollabEvent: () => () => {}
  }
  return {
    bridge,
    state: () => state,
    sent,
    stateReads: () => stateReads,
    refuse: (value) => (refused = value),
    hang: (value) => (hanging = value)
  }
}

const listingOf = (bots: Bot[], readAt: number): TowerIntent => ({
  type: 'sync-bots',
  listing: {
    hostId: 'local',
    complete: true,
    readAt,
    bots: bots.map((b) => ({ botId: b.id, name: b.name, createdAt: b.createdAt }))
  }
})

const LOCAL_ONLY: BotHostListing = { hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] }

const settle = async (): Promise<void> => {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}
const pass = async (ms: number): Promise<void> => {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}
const listed = (target: RuntimeClientTarget): string =>
  target.kind === 'environment' ? target.environmentId : target.kind
const readsOf = (): string[] =>
  rpc.mock.calls.filter(([, method]) => method === 'bots.list').map(([target]) => listed(target))
const active = (state: TowerState): string[] =>
  state.members
    .filter((m) => m.presence === 'active')
    .map((m) => (m.source.kind === 'bot' ? m.source.botId : ''))
    .toSorted()
const seatOf = (state: TowerState, botId: string): unknown =>
  state.members.find((m) => m.source.kind === 'bot' && m.source.botId === botId)?.seat
const completes = (sent: TowerBotListing[]): boolean[] => sent.map((listing) => listing.complete)

/** bots.list answers that the test gives one by one, in the order the reads were sent. */
function heldAnswers(): ((bots: Bot[]) => void)[] {
  const answers: ((bots: Bot[]) => void)[] = []
  rpc.mockImplementation(() => new Promise((resolve) => answers.push((bots) => resolve({ bots }))))
  return answers
}

let stopCatalog: () => void = () => {}

beforeEach(async () => {
  rpc.mockReset().mockResolvedValue({ bots: SIX })
  setBotHostListing(LOCAL_ONLY, undefined, true)
  // The sidebar's own read, before the office opens.
  stopCatalog = subscribeToBotCatalog(() => {})
  await settle()
  rpc.mockClear()
})

afterEach(() => {
  cleanup()
  stopCatalog()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('never calls a read sent before the mount complete, though it answers after it with fewer bots', async () => {
  const { bridge, state, sent } = office()
  // Another window already synced all twelve.
  await bridge.apply(listingOf(TWELVE, 1))
  sent.length = 0
  const answers = heldAnswers()
  void refreshBotHost('local')
  expect(readsOf()).toEqual(['local'])

  renderHook(() => useTowerBots(bridge, true, NO_STATE))
  await settle()
  // The office's own read waits behind the old one.
  expect(readsOf()).toEqual(['local'])

  answers[0](ORDINARY.slice(0, 5))
  await settle()
  expect(completes(sent)).not.toContain(true)
  expect(active(state())).toHaveLength(12)
  expect(state().commanderMemberId).not.toBeNull()

  expect(readsOf()).toEqual(['local', 'local'])
  answers[1](TWELVE)
  await settle()
  expect(completes(sent).at(-1)).toBe(true)
  expect(active(state())).toHaveLength(12)
  expect(state().members.filter((m) => m.presence === 'retired')).toEqual([])
})

it('a late old [a, b, c, d, x] neither retires e nor admits x, and the fresh list then adds x without moving e', async () => {
  const [a, b, c, d, e, x] = ['a', 'b', 'c', 'd', 'e', 'x'].map((id, i) => bot(id, i + 1))
  const { bridge, state } = office()
  await bridge.apply(listingOf([a, b, c, d, e], 1))
  expect(seatOf(state(), 'e')).toEqual({ floor: 1, seat: 1 })
  const answers = heldAnswers()
  void refreshBotHost('local')

  renderHook(() => useTowerBots(bridge, true, NO_STATE))
  await settle()
  answers[0]([a, b, c, d, x])
  await settle()
  expect(active(state())).toEqual(['a', 'b', 'c', 'd', 'e'])
  expect(seatOf(state(), 'e')).toEqual({ floor: 1, seat: 1 })
  expect(seatOf(state(), 'x')).toBeUndefined()

  answers[1]([a, b, c, d, e, x])
  await settle()
  expect(active(state())).toEqual(['a', 'b', 'c', 'd', 'e', 'x'])
  expect(seatOf(state(), 'e')).toEqual({ floor: 1, seat: 1 })
  expect(seatOf(state(), 'x')).toEqual({ floor: 2, seat: 0 })
})

const WITH_F: BotHostListing = {
  hosts: [
    { hostId: 'local', state: 'live' },
    { hostId: 'runtime:f', state: 'live' }
  ],
  updateNeeded: []
}
const hostF = (snapshot: TowerBotHostsSnapshot): TowerBotHostsSnapshot['hosts'][number] =>
  snapshot.hosts.find((host) => host.hostId === 'runtime:f')!

it('asks a host again when its read at the mount fails, and the read that lands clears the failure and is complete', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.useFakeTimers()
  const { bridge, state, sent } = office()
  let down = true
  rpc.mockImplementation((target) =>
    target.kind !== 'environment'
      ? Promise.resolve({ bots: SIX })
      : down
        ? Promise.reject(new Error('offline'))
        : Promise.resolve({ bots: [bot('z', 1)] })
  )
  setBotHostListing(WITH_F, undefined, true)
  const { result } = renderHook(() => useTowerBots(bridge, true, NO_STATE))
  await pass(0)
  expect(readsOf().filter((host) => host === 'f')).toHaveLength(1)
  expect(hostF(result.current).failed).toBe(true)
  expect(towerBotHostsSettled(result.current)).toBe(true)
  expect(sent.filter((listing) => listing.hostId === 'runtime:f')).toEqual([])

  down = false
  await pass(999)
  expect(readsOf().filter((host) => host === 'f')).toHaveLength(1)
  await pass(1)
  expect(readsOf().filter((host) => host === 'f')).toHaveLength(2)
  expect(hostF(result.current).failed).toBe(false)
  expect(hostF(result.current).listed).toBe(true)
  expect(completes(sent.filter((listing) => listing.hostId === 'runtime:f'))).toEqual([true])
  expect(active(state())).toContain('z')
  await pass(60_000)
  expect(readsOf().filter((host) => host === 'f')).toHaveLength(2)
  setBotHostListing(LOCAL_ONLY, undefined, true)
})

it('gives up on a host whose read keeps failing after three retries, and retires no one for it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.useFakeTimers()
  const { bridge, state, sent } = office()
  await bridge.apply({
    type: 'sync-bots',
    listing: {
      hostId: 'runtime:g',
      complete: true,
      readAt: 1,
      bots: [{ botId: 'kept', name: 'kept', createdAt: 1 }]
    }
  })
  rpc.mockImplementation((target) =>
    target.kind === 'environment'
      ? Promise.reject(new Error('offline'))
      : Promise.resolve({ bots: SIX })
  )
  setBotHostListing(
    { hosts: [LOCAL_ONLY.hosts[0], { hostId: 'runtime:g', state: 'live' }], updateNeeded: [] },
    undefined,
    true
  )
  renderHook(() => useTowerBots(bridge, true, NO_STATE))
  await pass(0)
  await pass(1_000)
  await pass(2_000)
  await pass(4_000)
  expect(readsOf().filter((host) => host === 'g')).toHaveLength(4)
  await pass(60_000)
  expect(readsOf().filter((host) => host === 'g')).toHaveLength(4)
  expect(sent.filter((listing) => listing.hostId === 'runtime:g').slice(1)).toEqual([])
  expect(active(state())).toContain('kept')
  setBotHostListing(LOCAL_ONLY, undefined, true)
})

const useOffice = (bridge: TowerBridge): { read: TowerStateRead; hosts: TowerBotHostsSnapshot } => {
  const read = useTowerState(bridge)
  return { read, hosts: useTowerBots(bridge, true, read) }
}

it('sends the complete listing again, send time unchanged, once an automatic retry reads the state', async () => {
  vi.useFakeTimers()
  const { bridge, state, sent, refuse, hang, stateReads } = office()
  refuse(true)
  hang(true)
  const { result } = renderHook(() => useOffice(bridge))
  await pass(9_000)
  // One old list from before the mount and the complete one, both refused; no timer sends them again.
  expect(completes(sent)).toEqual([false, true])
  refuse(false)
  hang(false)
  await pass(3_999)
  expect(stateReads()).toBe(2)
  expect(state().members).toEqual([])
  // The state read sent at 6 seconds timed out at 11; its retry goes at 13.
  await pass(1)
  expect(stateReads()).toBe(3)
  expect(result.current.read.error).toBeNull()
  expect(completes(sent)).toEqual([false, true, true])
  expect(sent[2]).toEqual(sent[1])
  expect(active(state())).toEqual(['fable', 'o1', 'o2', 'o3', 'o4', 'o5'])
  expect(state().revision).toBe(1)
  expect(result.current.read.state?.revision).toBe(1)
  await pass(60_000)
  expect(sent).toHaveLength(3)
})

it('sends nothing more while everything is refused, then delivers the same listing when the owner retries', async () => {
  vi.useFakeTimers()
  const { bridge, state, sent, refuse, stateReads } = office()
  refuse(true)
  const { result } = renderHook(() => useOffice(bridge))
  await pass(7_000)
  expect(result.current.read.error).toBe('unreadable')
  expect(stateReads()).toBe(4)
  expect(completes(sent)).toEqual([false, true])
  await pass(60_000)
  expect(sent).toHaveLength(2)
  expect(stateReads()).toBe(4)

  refuse(false)
  await pass(30_000)
  expect(sent).toHaveLength(2)
  act(() => result.current.read.retry())
  await pass(0)
  expect(result.current.read.error).toBeNull()
  expect(sent).toHaveLength(3)
  expect(sent[2]).toEqual(sent[1])
  expect(active(state())).toEqual(['fable', 'o1', 'o2', 'o3', 'o4', 'o5'])
  expect(state().revision).toBe(1)
  expect(result.current.read.state?.revision).toBe(1)
  await pass(60_000)
  expect(sent).toHaveLength(3)
})

it('starts the count over on a retry click though the state stays unreadable', async () => {
  vi.useFakeTimers()
  const { bridge, sent, refuse } = office()
  refuse(true)
  const { result } = renderHook(() => useOffice(bridge))
  await pass(7_000)
  expect(completes(sent)).toEqual([false, true])
  act(() => result.current.read.retry())
  await pass(7_000)
  expect(result.current.read.error).toBe('unreadable')
  expect(completes(sent)).toEqual([false, true, true])
})
