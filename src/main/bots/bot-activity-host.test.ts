import { describe, expect, it, vi } from 'vitest'
import type { AgentStatusIpcPayload } from '../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { OrchestrationSessionWorker } from '../../shared/orchestration-session-workers'
import { chatPaneKey } from '../../shared/agent-session/view/structured-agent-session-projection'
import { makeTestBot } from './bot.test-fixture'
import { readBotActivity, type BotActivityHost, type BotWorkerCreators } from './bot-activity-host'
import { botShareActivityHost } from './team-share/bot-share-activity'

const commander = makeTestBot({
  id: 'bot-neon',
  folderWorkspaceId: 'home-neon',
  chatSessionId: 'home-chat-neon'
})
const OFFICE_SEAT = 'bot-group-member-office-neon'
const THREAD_SEAT = 'bot-group-member-thread-neon'

function liveWorkerRow(
  dispatchId: string,
  parentSessionId: string,
  title: string
): AgentStatusIpcPayload {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Activity reads only these fields of a row.
  return {
    paneKey: `pane-${dispatchId}`,
    worktreeId: 'repo::/worktree',
    receivedAt: 10,
    state: 'working',
    stateStartedAt: 10,
    prompt: '',
    connectionId: null,
    orchestration: {
      taskId: `task-${dispatchId}`,
      dispatchId,
      dispatchStatus: 'dispatched',
      taskTitle: title,
      parentPaneKey: chatPaneKey(parentSessionId)
    }
  } as unknown as AgentStatusIpcPayload
}

function completedRecordedWorker(dispatchId: string, title: string): OrchestrationSessionWorker {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: recordedWorkerRow reads only these fields.
  return {
    dispatchId,
    title,
    state: 'completed',
    agent: 'antigravity',
    paneKey: null,
    worktreeId: 'repo::/worktree-done',
    startedAt: 5
  } as unknown as OrchestrationSessionWorker
}

describe('readBotActivity group seat creators', () => {
  it('includes Office group and thread bot-group-member-* seats in creators and attributes live and recorded workers', async () => {
    const recordedWorkers = vi.fn(async (creators: BotWorkerCreators) => {
      expect(creators.loftSessionIds).toContain(OFFICE_SEAT)
      expect(creators.loftSessionIds).toContain(THREAD_SEAT)
      expect(creators.paneKeys).toContain(chatPaneKey(OFFICE_SEAT))
      expect(creators.paneKeys).toContain(chatPaneKey(THREAD_SEAT))
      return [
        {
          worker: completedRecordedWorker('ctx_done', 'Finished Office dispatch'),
          creatorSessionId: OFFICE_SEAT,
          creatorPaneKey: null
        }
      ]
    })
    const host: BotActivityHost = {
      bots: () => [commander],
      externalConversations: () => [],
      chatTabs: async () => [{ sessionId: 'home-chat-neon', title: 'Home' }],
      groupSessions: () => [
        { sessionId: OFFICE_SEAT, title: 'Office' },
        { sessionId: THREAD_SEAT, title: 'Sync audit thread' }
      ],
      statusRows: () => [
        liveWorkerRow('ctx_live', OFFICE_SEAT, 'Live Office worker'),
        liveWorkerRow('ctx_thread', THREAD_SEAT, 'Live thread worker')
      ],
      automations: () => [],
      automationRuns: () => new Map(),
      recordedWorkers
    }

    const activity = await readBotActivity(host, commander.id)
    expect(recordedWorkers).toHaveBeenCalledTimes(1)
    expect(activity.workers.map((w) => [w.dispatchId, w.title, w.origin])).toEqual([
      ['ctx_live', 'Live Office worker', { kind: 'session', label: 'Office' }],
      ['ctx_thread', 'Live thread worker', { kind: 'session', label: 'Sync audit thread' }]
    ])
    expect(activity.completed).toEqual([
      expect.objectContaining({
        kind: 'worker',
        dispatchId: 'ctx_done',
        title: 'Finished Office dispatch',
        dot: 'done',
        origin: { kind: 'session', label: 'Office' }
      })
    ])

    // Teammate-scoped activity must not include the owner's private Office/group seats.
    const teammateRecorded = vi.fn(async () => [])
    const teammate = await readBotActivity(
      botShareActivityHost({ ...host, recordedWorkers: teammateRecorded }, commander, [
        { sessionId: 'teammate-chat', title: 'Shared' }
      ]),
      commander.id
    )
    expect(teammate.workers).toEqual([])
    expect(teammate.completed).toEqual([])
    expect(teammateRecorded).toHaveBeenCalledWith({
      loftSessionIds: ['teammate-chat'],
      paneKeys: [chatPaneKey('teammate-chat')]
    })
  })
})
