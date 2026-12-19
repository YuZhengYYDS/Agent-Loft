import { afterEach, expect, it } from 'vitest'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { readAgentJournalTurn } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import {
  HOST_TEST_NOW as NOW,
  HOST_TEST_SESSION as SESSION,
  HOST_TEST_THREAD as THREAD
} from '../host/testing/structured-agent-session-host-test-data.test-fixture'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from '../host/testing/structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from '../host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'

// Idle compaction through the real host: input that arrives while it runs interrupts it, the
// compaction ends cancelled, and the queued messages then start in the order they were sent.
const HOUR = 60 * 60_000
let rig: QueuedMessageTestRig | undefined
afterEach(async () => {
  await rig?.dispose()
  rig = undefined
})

const textOf = (call: { body: { blocks: readonly { type: string; text?: string }[] } }) =>
  call.body.blocks.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n')

it('gives way to input that arrives while an idle compaction runs', async () => {
  rig = await createQueuedMessageTestRig({
    hostDeps: { idleCompaction: { enabled: () => true } },
    // A one-hour cache at 90% of its life: compaction is due as the turn ends.
    wrapAdapter: (adapter) =>
      Object.assign(adapter, {
        promptCacheClock: () => ({
          requestedAt: NOW - 0.9 * HOUR,
          ttlMs: HOUR,
          contextTokens: 300_000
        })
      })
  })
  const current = rig
  const first = await current.workingSend()
  await current.settleAccepted(first, 't1')
  const turn = (state: 'running' | 'completed') =>
    current
      .providerEvents()
      .appendItem(
        { provider: 'claude', sessionId: THREAD, uuid: 't1' },
        state === 'running'
          ? { kind: 'turn', turnId: 't1', state }
          : { kind: 'turn', turnId: 't1', state, outcome: 'success', completedAt: NOW },
        { turnScope: AGENT_JOURNAL_THREAD_SCOPE }
      )
  turn('running')
  turn('completed')
  await current.host.flushStreamedEvents(SESSION)
  await eventually(() => expect(current.compact).toHaveBeenCalledTimes(1))
  const { command } = current.compact.mock.calls[0]![0]

  const one = current.send('one', 'queue-if-active')
  const two = current.send('two', 'queue-if-active')
  await Promise.all([one.result, two.result])
  await eventually(() =>
    expect(current.interruptTurn).toHaveBeenCalledWith(
      expect.objectContaining({ turnId: command.turnId })
    )
  )
  expect(current.dispatch).toHaveBeenCalledTimes(1)

  // The provider ends the stopped compaction as cancelled.
  current.providerEvents().appendLifecycleBatch!(
    `turn-completed:${command.clientMessageId}`,
    [
      {
        kind: 'item',
        identity: command.identity,
        body: {
          ...command.running,
          state: 'interrupted',
          outcome: 'cancellation',
          completedAt: NOW
        },
        turnScope: AGENT_JOURNAL_THREAD_SCOPE
      }
    ],
    { lifecycle: true }
  )
  await current.host.flushStreamedEvents(SESSION)

  await eventually(() => expect(current.dispatch).toHaveBeenCalledTimes(2))
  expect(textOf(current.dispatch.mock.calls[1]![0])).toBe('one')
  expect(await current.drafts()).toEqual([{ messageId: two.id, state: 'waiting' }])
  const page = await current.host.history({ sessionId: SESSION, direction: 'tail' })
  const compaction = page.ok
    ? page.page.items
        .map(({ body }) => readAgentJournalTurn(body))
        .find((row) => row?.turnId === command.turnId)
    : undefined
  expect(compaction).toMatchObject({ state: 'interrupted', outcome: 'cancellation' })
  expect(current.interruptTurn).toHaveBeenCalledTimes(1)
})
