import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readAgentJournalTurn } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import {
  errorRows,
  openStopJournal
} from '../../../native-chat/agent-session-journal/journal-stop-writer.test-fixture'
import { ClaudeControlRequestError } from '../../sdk-transport/claude-agent-sdk-control-requests'
import { createClaudeJournalTranslator } from '../journal/claude-structured-journal-translation'
import type { ClaudeSession } from '../claude-structured-session-state'
import { interruptClaudeTurnOnly } from './claude-structured-control-actions'

// Idle compaction gives way to new input with the turn-only interrupt; Claude then answers the
// compact with a result and no boundary. Stopped, that reads as cancelled; an interrupt Claude
// refused stopped nothing, so the compaction's own failure stands.
const NOW = 1_800_000_000_000
const TURN = 'compact:op-1'
let journal: ReturnType<typeof openStopJournal>
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  journal = openStopJournal()
})
afterEach(() => {
  journal.close()
  vi.useRealTimers()
})

async function compactionInterrupted(interrupt: () => Promise<void>, result: object) {
  const translator = createClaudeJournalTranslator({ sink: journal.sink })
  translator.beginCommand({
    providerSessionId: 'claude-session-1',
    clientMessageId: 'op-1',
    sentUuid: 'sent-1',
    turnId: TURN,
    identity: { provider: 'loft', clientMessageId: 'op-1' },
    resultIdentity: { provider: 'loft', clientMessageId: 'op-1-result' },
    running: {
      kind: 'turn',
      turnId: TURN,
      state: 'running',
      startedAt: NOW,
      userItemId: 'orca:op-1'
    }
  })
  const session = { fence: 1, translator, connection: { interrupt } } as unknown as ClaudeSession
  const outcome = await interruptClaudeTurnOnly(
    { sessionId: 'chat-1', turnId: TURN, fence: 1 },
    new Map([['chat-1', session]])
  )
  translator.handle({
    type: 'message',
    sessionId: 'chat-1',
    observedAt: NOW + 1_000,
    message: {
      type: 'result',
      num_turns: 0,
      session_id: 'claude-session-1',
      parent_tool_use_id: null,
      user_message_uuid: 'sent-1',
      ...result
    }
  })
  const turn = journal
    .items()
    .map((item) => readAgentJournalTurn(item.body))
    .find((row) => row?.turnId === TURN)
  return { outcome, turn }
}

it('ends a compaction stopped by the turn-only interrupt as cancelled, with no error row', async () => {
  const { outcome, turn } = await compactionInterrupted(async () => undefined, {
    subtype: 'success',
    is_error: false,
    result: ''
  })
  expect(outcome).toMatchObject({ cancelled: true })
  expect(turn).toMatchObject({ state: 'interrupted', outcome: 'cancellation' })
  expect(errorRows(journal.items())).toEqual([])
})

it('records a real compaction failure after Claude refused the interrupt', async () => {
  const { outcome, turn } = await compactionInterrupted(
    async () => {
      throw new ClaudeControlRequestError('interrupt', 'no turn to interrupt')
    },
    { subtype: 'error_during_execution', is_error: true, result: 'API Error: 500' }
  )
  expect(outcome).toMatchObject({ cancelled: false })
  expect(turn).toMatchObject({ state: 'completed', outcome: 'failure' })
})
