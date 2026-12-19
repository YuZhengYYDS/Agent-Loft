import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { readAgentJournalTurn } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import {
  errorRows,
  openStopJournal
} from '../../../native-chat/agent-session-journal/journal-stop-writer.test-fixture'
import { createClaudeJournalTranslator } from '../journal/claude-structured-journal-translation'
import type { ClaudeSession } from '../claude-structured-session-state'
import { interruptClaudeTurnOnly } from './claude-structured-control-actions'

// Idle compaction gives way to new input with the turn-only interrupt; Claude then answers the
// compact with a plain success and no boundary. That must read as cancelled, not as a failed turn.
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

it('ends a compaction stopped by the turn-only interrupt as cancelled, with no error row', async () => {
  const translator = createClaudeJournalTranslator({ sink: journal.sink })
  translator.beginCommand({
    providerSessionId: 'claude-session-1',
    clientMessageId: 'op-1',
    sentUuid: 'sent-1',
    turnId: TURN,
    identity: { provider: 'orca', clientMessageId: 'op-1' },
    resultIdentity: { provider: 'orca', clientMessageId: 'op-1-result' },
    running: {
      kind: 'turn',
      turnId: TURN,
      state: 'running',
      startedAt: NOW,
      userItemId: 'orca:op-1'
    }
  })
  const session = {
    fence: 1,
    translator,
    connection: { interrupt: async () => undefined }
  } as unknown as ClaudeSession
  const outcome = await interruptClaudeTurnOnly(
    { sessionId: 'chat-1', turnId: TURN, fence: 1 },
    new Map([['chat-1', session]])
  )
  expect(outcome).toMatchObject({ cancelled: true })

  translator.handle({
    type: 'message',
    sessionId: 'chat-1',
    observedAt: NOW + 1_000,
    message: {
      type: 'result',
      subtype: 'success',
      is_error: false,
      num_turns: 0,
      result: '',
      session_id: 'claude-session-1',
      parent_tool_use_id: null,
      user_message_uuid: 'sent-1'
    }
  })
  const turn = journal
    .items()
    .map((item) => readAgentJournalTurn(item.body))
    .find((row) => row?.turnId === TURN)
  expect(turn).toMatchObject({ state: 'interrupted', outcome: 'cancellation' })
  expect(errorRows(journal.items())).toEqual([])
})
