// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'
import type { SharedBotHostsState } from '../../../../../shared/bots/shared-bot-hosts'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import { formatTowerEmployeeNo } from '../../../../../shared/tower/tower-employee-no'
import { planTowerFloors } from '../../../../../shared/tower/tower-floor-plan'
import type { TowerIntent, TowerState } from '../../../../../shared/tower/tower-state-contract'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { subscribeToBotCatalog } from '@/lib/bot-catalog'
import { setBotHostListing, type BotHostListing } from '@/lib/bot-catalog-snapshot'
import { installSharedBotHostCatalog } from '@/runtime/hosts/shared-bot-hosts/shared-bot-host-catalog'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type * as RuntimeRpcCall from '@/runtime/rpc/calls/runtime-rpc-call'
import { towerBotHostsSettled } from './tower-bot-listings'
import { buildTowerView } from './tower-view-build'
import { NO_TOWER_BOT_HOSTS } from './use-tower-bot-hosts'
import { useTowerBots } from './use-tower-bot-sync'

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (original) => ({
  ...(await original<typeof RuntimeRpcCall>()),
  callRuntimeRpc: vi.fn()
}))

const rpc = vi.mocked(callRuntimeRpc)
const NO_STATE = { state: null, retries: 0 }

const bot = (id: string, createdAt: number, name = id): Bot =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the listing reads only id, name and createdAt.
  ({ id, name, createdAt }) as Bot

// Eleven ordinary bots and the default commander, made between the fifth and the sixth.
const TEAM: Bot[] = [
  ...[1, 2, 3, 4, 5].map((n) => bot(`o${n}`, n)),
  bot('fable', 5.5, 'Fable 5.2'),
  ...[6, 7, 8, 9, 10, 11].map((n) => bot(`o${n}`, n))
]

/** The main process: the real reducer behind the bridge. */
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

const LOCAL_ONLY: BotHostListing = { hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] }
const WITH_SERVER: BotHostListing = {
  hosts: [
    { hostId: 'local', state: 'live' },
    { hostId: 'runtime:r', state: 'live' }
  ],
  updateNeeded: []
}

const settle = async (): Promise<void> => {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}
const listed = (target: RuntimeClientTarget): string =>
  target.kind === 'environment' ? target.environmentId : target.kind
const readsOf = (): string[] =>
  rpc.mock.calls.filter(([, method]) => method === 'bots.list').map(([target]) => listed(target))
const botIds = (state: TowerState, seats: readonly (string | null)[]): (string | null)[] =>
  seats.map((memberId) => {
    const member = state.members.find((m) => m.memberId === memberId)
    return member?.source.kind === 'bot' ? member.source.botId : null
  })

let stopCatalog: () => void = () => {}

beforeEach(async () => {
  rpc.mockReset().mockResolvedValue({ bots: TEAM })
  setBotHostListing(LOCAL_ONLY, undefined, true)
  // The sidebar's own read, before the office opens: the list the office finds is an old one.
  stopCatalog = subscribeToBotCatalog(() => {})
  await settle()
  rpc.mockClear()
})

afterEach(() => {
  // An office left mounted would make its own reads in the next test.
  cleanup()
  stopCatalog()
})

it('reads the local list once on opening, and that read seats the default commander with no hole', async () => {
  const { bridge, state, sent } = office()
  const empty = state()
  let answer: (value: { bots: Bot[] }) => void = () => {}
  rpc.mockImplementation(() => new Promise((resolve) => (answer = resolve)))

  const { result, rerender } = renderHook(() => useTowerBots(bridge, true, NO_STATE))
  expect(readsOf()).toEqual(['local'])
  // The list from before the mount retires and admits no one.
  expect(sent.map((intent) => intent.type === 'sync-bots' && intent.listing.complete)).toEqual([
    false
  ])
  expect(state()).toBe(empty)

  answer({ bots: TEAM })
  await settle()
  expect(sent.map((intent) => intent.type === 'sync-bots' && intent.listing.complete)).toEqual([
    false,
    true
  ])
  const commander = state().members.find((m) => m.memberId === state().commanderMemberId)
  expect(commander?.source).toEqual({ kind: 'bot', hostId: 'local', botId: 'fable' })
  expect(commander?.seat).toBeNull()
  const plan = planTowerFloors(state())
  expect(plan.regularFloors).toBe(3)
  expect(plan.commanderFloor).toBe(4)
  expect(plan.floors.map((floor) => botIds(state(), floor.seats))).toEqual([
    ['o1', 'o5', 'o2', 'o3', 'o4'],
    ['o6', 'o10', 'o7', 'o8', 'o9'],
    ['o11', null, null, null, null]
  ])
  expect(towerBotHostsSettled(result.current)).toBe(true)

  rerender()
  await settle()
  expect(readsOf()).toEqual(['local'])
})

it('reads a host that comes online after the mount when it does, once', async () => {
  const { bridge } = office()
  setBotHostListing(
    { hosts: [LOCAL_ONLY.hosts[0], { hostId: 'runtime:r', state: 'offline' }], updateNeeded: [] },
    undefined,
    true
  )
  const { rerender } = renderHook(() => useTowerBots(bridge, true, NO_STATE))
  await settle()
  expect(readsOf()).toEqual(['local'])
  act(() => void setBotHostListing(WITH_SERVER, undefined, true))
  await settle()
  rerender()
  expect(readsOf()).toEqual(['local', 'r'])
})

it('with the Bots feature off reads and sends nothing, is settled, and shows bot members by their last name', async () => {
  const { bridge, state, sent } = office()
  await bridge.apply({ type: 'sync-bots', listing: listingOf(TEAM.slice(4, 7)) })
  sent.length = 0
  const before = state()

  const { result } = renderHook(() => useTowerBots(bridge, false, NO_STATE))
  await settle()
  expect(result.current).toBe(NO_TOWER_BOT_HOSTS)
  expect(towerBotHostsSettled(result.current)).toBe(true)
  expect(readsOf()).toEqual([])
  expect(sent).toEqual([])
  expect(state()).toBe(before)

  const view = buildTowerView({
    ready: true,
    botsEnabled: false,
    state: state(),
    plan: planTowerFloors(state()),
    botsByRef: new Map(),
    bots: [],
    sessionRows: [],
    groups: [],
    board: null,
    deps: {
      hostOffline: () => false,
      hostLabel: () => null,
      specialties: new Map(),
      templateTitle: () => null,
      agentLabel: (agent) => agent,
      formatEmployeeNo: formatTowerEmployeeNo,
      personMascotId: () => 'R3',
      itemFacts: () => null,
      extraTasks: () => []
    }
  })
  expect(view.ready).toBe(true)
  expect(view.error).toBeNull()
  expect(view.botsEnabled).toBe(false)
  expect(view.members.map((m) => [m.name, m.status, m.isCommander])).toEqual([
    ['Fable 5.2', 'idle', true],
    ['o5', 'idle', false],
    ['o6', 'idle', false]
  ])
  expect(view.candidates).toEqual([])
})

const listingOf = (bots: Bot[]): Extract<TowerIntent, { type: 'sync-bots' }>['listing'] => ({
  hostId: 'local',
  complete: true,
  readAt: 1,
  bots: bots.map((b) => ({ botId: b.id, name: b.name, createdAt: b.createdAt }))
})

it('goes on with this computer alone when the host directory cannot be read, and adds the others when it can', async () => {
  let changed: (state: SharedBotHostsState) => void = () => {}
  vi.stubGlobal('api', {
    sharedBotHosts: {
      list: () => Promise.reject(new Error('main is not answering')),
      onChanged: (listener: typeof changed) => {
        changed = listener
        return () => {}
      }
    }
  })
  // The directory never hydrates: main's list of shared hosts failed.
  setBotHostListing(WITH_SERVER, undefined, false)
  const uninstall = installSharedBotHostCatalog()
  try {
    await settle()
    const { bridge, state } = office()
    const { result } = renderHook(() => useTowerBots(bridge, true, NO_STATE))
    await settle()
    expect(result.current.hydrated).toBe(true)
    expect(result.current.hosts.map((host) => host.hostId)).toEqual(['local'])
    expect(towerBotHostsSettled(result.current)).toBe(true)
    expect(readsOf()).toEqual(['local'])
    expect(state().members).toHaveLength(12)

    act(() => {
      changed({ hosts: [], sharing: false })
      setBotHostListing(WITH_SERVER, undefined, true)
    })
    await settle()
    expect(result.current.hosts.map((host) => host.hostId)).toEqual(['local', 'runtime:r'])
    expect(towerBotHostsSettled(result.current)).toBe(true)
    expect(readsOf()).toEqual(['local', 'r'])
  } finally {
    uninstall()
    vi.unstubAllGlobals()
    setBotHostListing(LOCAL_ONLY, undefined, true)
  }
})

it('does not send overlapping or duplicate sync-bots when mounted simultaneously by sidebar and dialog', async () => {
  let state = emptyTowerState()
  let completeInFlight = 0
  let maxConcurrentComplete = 0
  const sentCompleteReadAts: number[] = []
  let n = 0
  const pendingComplete: (() => void)[] = []
  const bridge: TowerBridge = {
    apply: (intent) => {
      const out = applyTowerIntent(state, intent, { now: 1, newId: () => `m${++n}` })
      state = out.state
      if (intent.type !== 'sync-bots' || !intent.listing.complete) {
        return Promise.resolve(out)
      }
      completeInFlight += 1
      maxConcurrentComplete = Math.max(maxConcurrentComplete, completeInFlight)
      sentCompleteReadAts.push(intent.listing.readAt)
      return new Promise((resolve) => {
        pendingComplete.push(() => {
          completeInFlight -= 1
          resolve(out)
        })
      })
    },
    getState: () => Promise.resolve(state),
    onChanged: () => () => {},
    onCollabEvent: () => () => {}
  }

  // First mount (sidebar) and second simultaneous mount (open PixelOffice dialog).
  const first = renderHook(() => useTowerBots(bridge, true, NO_STATE))
  const second = renderHook(() => useTowerBots(bridge, true, NO_STATE))
  await settle()

  while (pendingComplete.length > 0) {
    pendingComplete.shift()!()
    await settle()
  }

  // Single owner performs one host read and one complete sync-bots; zero overlap or duplicates.
  expect(readsOf()).toEqual(['local'])
  expect(maxConcurrentComplete).toBe(1)
  expect(sentCompleteReadAts).toHaveLength(1)
  expect(second.result.current.hosts).toEqual(first.result.current.hosts)
  expect(state.members.filter((m) => m.presence === 'active')).toHaveLength(12)
})
