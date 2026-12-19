import { expect, it, vi } from 'vitest'
import type { StructuredAgentSessionHostSession } from '../host/structured-agent-session-host-types'
import type { StructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import { StructuredAgentSessionIdleSweep } from './structured-agent-session-idle-sweep'

const MINUTE = 60_000

function sweepOf(chatIdleMs: number | null, clock: { now: number }) {
  const at = new Map([
    ['bot', 0],
    ['chat', 0]
  ])
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: with no child, the sweep reads only `child` before it closes a handle.
  const handle = { child: null } as unknown as StructuredAgentSessionHostSession
  const sessions = Object.assign(
    new Map<string, StructuredAgentSessionHostSession>([
      ['bot', handle],
      ['chat', handle]
    ]),
    { lastActivityAt: (id: string) => at.get(id), touch: () => {} }
  )
  const closeConversation = vi.fn(async (_sessionId: string) => true)
  const sweep = new StructuredAgentSessionIdleSweep({
    sessions,
    serialize: async (_id, task) => task(),
    now: () => clock.now,
    isDisposed: () => false,
    deliveryActive: () => false,
    childWorkOpen: () => false,
    hasOpenDispatch: () => false,
    providerHoldsDispatch: () => false,
    confirmIdle: () => undefined,
    drainProviderEvidence: async () => undefined,
    store: { getConversation: () => null, replacedRuntime: () => undefined },
    stopAgent: async () => {},
    stopStartingAgent: async () => {},
    startTimed: () => false,
    closeConversation,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: these sessions never fail a step.
    logger: { warn: () => {} } as unknown as StructuredAgentSessionLogger,
    idleMs: () => chatIdleMs,
    botChat: (id) => id === 'bot'
  })
  return { sweep, closed: () => closeConversation.mock.calls.map(([id]) => id).sort() }
}

it('keeps a bot chat for two hours while other chats keep the chat setting', async () => {
  const clock = { now: 31 * MINUTE }
  const { sweep, closed } = sweepOf(30 * MINUTE, clock)
  await sweep.tick()
  expect(closed()).toEqual(['chat'])

  clock.now = 119 * MINUTE
  await sweep.tick()
  expect(closed()).toEqual(['chat', 'chat'])

  clock.now = 121 * MINUTE
  await sweep.tick()
  expect(closed()).toEqual(['bot', 'chat', 'chat', 'chat'])
})

it('lets a longer chat setting outlast the bot minimum', async () => {
  const clock = { now: 200 * MINUTE }
  const { sweep, closed } = sweepOf(240 * MINUTE, clock)
  await sweep.tick()
  expect(closed()).toEqual([])
  clock.now = 241 * MINUTE
  await sweep.tick()
  expect(closed()).toEqual(['bot', 'chat'])
})
