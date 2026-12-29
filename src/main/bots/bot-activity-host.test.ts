import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AgentStatusIpcPayload } from '../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { OrchestrationSessionWorker } from '../../shared/orchestration-session-workers'
import { chatPaneKey } from '../../shared/agent-session/view/structured-agent-session-projection'
import { recordedWorkerRow } from '../../shared/bots/bot-activity-recorded-workers'
import { folderWorkspaceKey } from '../../shared/workspace/identity/workspace-scope'
import { setStructuredAgentSessionHost } from '../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { makeTestBot } from './bot.test-fixture'
import { readBotActivity, type BotActivityHost, type BotWorkerCreators } from './bot-activity-host'
import { readBotShareActivity } from './team-share/bot-share-activity'

const commander = makeTestBot({
  id: 'bot-neon',
  folderWorkspaceId: 'home-neon',
  chatSessionId: 'home-chat-neon',
  shares: [
    {
      kind: 'account',
      shareId: 'share-alice',
      accountId: 'acct-alice',
      name: 'Alice',
      email: 'alice@example.com',
      addedAt: 1,
      homeSessionId: 'alice-home'
    }
  ]
})
const OFFICE_SEAT = 'bot-group-member-office-neon'
const THREAD_SEAT = 'bot-group-member-thread-neon'

afterEach(() => {
  setStructuredAgentSessionHost(null)
})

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

function completedRecordedWorker(
  dispatchId: string,
  title: string,
  startedAt = 5,
  settledAt: number | null = 50
): OrchestrationSessionWorker {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: recordedWorkerRow reads only these fields.
  return {
    dispatchId,
    title,
    state: 'completed',
    agent: 'antigravity',
    paneKey: null,
    worktreeId: 'repo::/worktree-done',
    startedAt,
    settledAt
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
          worker: completedRecordedWorker('ctx_done', 'Finished Office dispatch', 5, 99),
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
        at: 99,
        origin: { kind: 'session', label: 'Office' }
      })
    ])
  })

  it('keeps teammate readBotShareActivity isolated through the real entry without exposing owner Office seats', async () => {
    const db = new OrchestrationDb(':memory:')
    try {
      db.recordBotConversationActsFor('alice-home', {
        actsFor: [
          {
            kind: 'person',
            source: 'orca',
            userId: 'acct-alice',
            name: 'Alice',
            workspaceId: null,
            role: 'member'
          }
        ]
      })
      const homeWs = folderWorkspaceKey(commander.folderWorkspaceId)
      const recordOf = (sessionId: string) => ({
        sessionId,
        provider: 'claude' as const,
        location: {
          executionHostId: 'local' as const,
          workspaceId: homeWs,
          cwd: '/tmp/home-neon'
        },
        createdAt: 1,
        updatedAt: 10
      })
      const records = [recordOf('home-chat-neon'), recordOf(OFFICE_SEAT), recordOf('alice-home')]
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: listBotChats reads only these store methods.
      setStructuredAgentSessionHost({
        deps: {
          store: {
            getRecord: (id: string) => records.find((r) => r.sessionId === id) ?? null,
            getConversation: (id: string) => records.find((r) => r.sessionId === id) ?? null,
            listConversations: () => records,
            getVisibleSessionTabIndex: () => ({
              present: true,
              sessionIds: ['home-chat-neon', 'alice-home']
            }),
            isSessionInBackground: (id: string) => id === OFFICE_SEAT
          }
        }
      } as never)

      const recordedWorkers = vi.fn(async () => [])
      const baseHost: BotActivityHost = {
        bots: () => [commander],
        externalConversations: () => [],
        chatTabs: async () => [{ sessionId: 'home-chat-neon', title: 'Home' }],
        groupSessions: () => [{ sessionId: OFFICE_SEAT, title: 'Office' }],
        statusRows: () => [
          liveWorkerRow('ctx_office', OFFICE_SEAT, 'Owner Office worker'),
          liveWorkerRow('ctx_alice', 'alice-home', 'Alice worker')
        ],
        automations: () => [],
        automationRuns: () => new Map(),
        recordedWorkers
      }
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: readBotShareActivity reads only these runtime methods.
      const runtime = {
        bots: { list: () => [commander] },
        ensureStructuredAgentSessionHost: async () => {},
        getOrchestrationDb: () => db,
        lookAround: {
          botOfLook: () => null,
          botOfTidyUp: () => null
        }
      } as never

      const teammate = await readBotShareActivity(
        runtime,
        { kind: 'bot-share', botId: commander.id, accountId: 'acct-alice' },
        baseHost
      )
      expect(teammate.workers.map((w) => w.title)).toEqual(['Alice worker'])
      expect(teammate.completed).toEqual([])
      expect(recordedWorkers).toHaveBeenCalledWith({
        loftSessionIds: ['alice-home'],
        paneKeys: [chatPaneKey('alice-home')]
      })
    } finally {
      db.close()
    }
  })

  it('orders settled dispatches by completed_at before applying recentLimit so active group dispatches never evict completed Home records', () => {
    const db = new OrchestrationDb(':memory:')
    try {
      const insertDispatch = (
        id: string,
        creator: string,
        status: string,
        completedAt: string | null
      ) => {
        db.db
          .prepare(
            `INSERT INTO dispatch_contexts (id, task_id, status, creator_loft_session_id, completed_at)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(id, `task_${id}`, status, creator, completedAt)
      }
      // Two completed Home dispatches: d_home_older started first but completed LAST.
      insertDispatch('d_home_older', 'home-chat-neon', 'completed', '2026-12-29T10:30:00.000Z')
      insertDispatch('d_home_newer', 'home-chat-neon', 'completed', '2026-12-29T10:10:00.000Z')
      insertDispatch('d_office_old', OFFICE_SEAT, 'completed', '2026-12-29T10:05:00.000Z')
      // 25 newer in-progress group dispatches must NOT consume recentLimit=2 for settled records.
      for (let i = 0; i < 25; i += 1) {
        insertDispatch(`d_active_${i}`, OFFICE_SEAT, 'dispatched', null)
      }

      const rows = db.listDispatchesCreatedByAny(
        { loftSessionIds: ['home-chat-neon', OFFICE_SEAT], paneKeys: [] },
        2
      )
      const ids = rows.map((r) => r.id)
      // All 25 active dispatches + the 2 most recently completed dispatches (ordered by completed_at DESC).
      expect(ids).toHaveLength(27)
      expect(ids.slice(25)).toEqual(['d_home_older', 'd_home_newer'])
      expect(ids).not.toContain('d_office_old')

      const settledRow = recordedWorkerRow(
        completedRecordedWorker('d_home_older', 'Home task', 100, 999),
        { kind: 'chat' },
        null
      )
      expect(settledRow.at).toBe(999)

      const remoteSettledRow = recordedWorkerRow(
        {
          ...completedRecordedWorker('d_remote', 'Remote task', 100, 1000),
          host: 'remote',
          hostEnvironmentId: 'env-mac-studio'
        },
        { kind: 'chat' },
        null
      )
      expect(remoteSettledRow.hostId).toBe('runtime:env-mac-studio')
    } finally {
      db.close()
    }
  })

  it('preserves explicit turn failure and cancellation verdicts on unsettled nested dispatches during readBotActivity', async () => {
    const parentRow = liveWorkerRow('ctx_parent', OFFICE_SEAT, 'Parent worker')
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Activity reads only these fields of a row.
    const nestedFailedRow = {
      ...liveWorkerRow('ctx_nested_fail', OFFICE_SEAT, 'Nested failed turn'),
      state: 'done',
      stateStartedAt: 30,
      mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: 30 },
      orchestration: {
        taskId: 'task-nested-fail',
        dispatchId: 'ctx_nested_fail',
        dispatchStatus: 'dispatched',
        taskTitle: 'Nested failed turn',
        parentPaneKey: parentRow.paneKey
      }
    } as unknown as AgentStatusIpcPayload
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Activity reads only these fields of a row.
    const nestedCancelledRow = {
      ...liveWorkerRow('ctx_nested_cancel', OFFICE_SEAT, 'Nested cancelled turn'),
      state: 'done',
      stateStartedAt: 35,
      mainAgent: { state: 'done', outcome: 'cancellation', stateStartedAt: 35 },
      orchestration: {
        taskId: 'task-nested-cancel',
        dispatchId: 'ctx_nested_cancel',
        dispatchStatus: 'dispatched',
        taskTitle: 'Nested cancelled turn',
        parentPaneKey: parentRow.paneKey
      }
    } as unknown as AgentStatusIpcPayload
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: Activity reads only these fields of a row.
    const nestedLegacyInterruptedRow = {
      ...liveWorkerRow('ctx_nested_legacy_cancel', OFFICE_SEAT, 'Nested legacy interrupted turn'),
      state: 'done',
      stateStartedAt: 32,
      interrupted: true,
      orchestration: {
        taskId: 'task-nested-legacy-cancel',
        dispatchId: 'ctx_nested_legacy_cancel',
        dispatchStatus: 'dispatched',
        taskTitle: 'Nested legacy interrupted turn',
        parentPaneKey: parentRow.paneKey
      }
    } as unknown as AgentStatusIpcPayload

    const host: BotActivityHost = {
      bots: () => [commander],
      externalConversations: () => [],
      chatTabs: async () => [{ sessionId: 'home-chat-neon', title: 'Home' }],
      groupSessions: () => [{ sessionId: OFFICE_SEAT, title: 'Office' }],
      statusRows: () => [
        parentRow,
        nestedFailedRow,
        nestedCancelledRow,
        nestedLegacyInterruptedRow
      ],
      automations: () => [],
      automationRuns: () => new Map(),
      recordedWorkers: async () => []
    }

    const activity = await readBotActivity(host, commander.id)
    expect(activity.workers.map((w) => w.dispatchId)).toEqual(['ctx_parent'])
    expect(
      activity.completed.map((row) =>
        row.kind === 'worker' ? [row.dispatchId, row.dot, row.dispatchStatus] : null
      )
    ).toEqual([
      ['ctx_nested_cancel', 'interrupted', 'dispatched'],
      ['ctx_nested_legacy_cancel', 'interrupted', 'dispatched'],
      ['ctx_nested_fail', 'failed', 'dispatched']
    ])
  })
})
