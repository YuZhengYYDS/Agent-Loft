// The hook's promises to the write it observes: it cannot fail it, it reads only after it ended, and
// it costs no query while the office is closed or no window listens.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createLoftSessionId } from '../../shared/agent-session/identity/loft-session-address'
import type { TowerCollabEvent } from '../../shared/tower/tower-collab-contract'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { setTowerCollabObserver } from './collab-orchestration-hook'
import { TowerCollabSource, type TowerCollabSourceDeps } from './collab-source'
import { TowerService } from './tower-service'

const commanderSession = createLoftSessionId(() => '11111111-1111-4111-8111-111111111111')
const helperSession = createLoftSessionId(() => '22222222-2222-4222-8222-222222222222')
const address = (sessionId: string) => `agent_loft_session_id:${sessionId}`
const homes: Record<string, string> = {
  [commanderSession]: 'bot-commander',
  [helperSession]: 'bot-helper'
}
const bots = [
  { id: 'bot-commander', name: 'Fable' },
  { id: 'bot-helper', name: 'Helper' }
]

let db: OrchestrationDb
let tower: TowerService
let events: TowerCollabEvent[]
let deferred: (() => void)[]
let lookups: number

beforeEach(async () => {
  db = new OrchestrationDb(':memory:')
  events = []
  deferred = []
  lookups = 0
  let members = 0
  tower = new TowerService(emptyTowerState(), {
    storage: { save: async () => undefined },
    broadcast: () => undefined,
    newId: () => `m${++members}`
  })
  for (const [requestId, bot] of bots.entries()) {
    await tower.apply({
      type: 'add-bot',
      requestId: `r${requestId}`,
      hostId: 'local',
      botId: bot.id,
      name: bot.name
    })
  }
  vi.spyOn(tower, 'publishCollabEvent').mockImplementation((event) => void events.push(event))
})

afterEach(() => {
  setTowerCollabObserver(null)
  db.close()
})

async function open(overrides: Partial<TowerCollabSourceDeps> = {}): Promise<TowerCollabSource> {
  const source = await TowerCollabSource.open({
    tower,
    bots: {
      bots: () => bots,
      groupMemberBot: () => null,
      homeChatBot: (sessionId) => {
        lookups++
        return homes[sessionId] ?? null
      }
    },
    marks: {
      load: async () => ({ lastItemEventId: 0, playedIds: [] }),
      save: async () => undefined
    },
    items: async () => null,
    listening: () => true,
    defer: (run) => deferred.push(run),
    log: () => undefined,
    ...overrides
  })
  setTowerCollabObserver((observed, observation) => source.observe(observed, observation))
  return source
}

const flush = () => deferred.splice(0).forEach((run) => run())

function handoff(target: OrchestrationDb = db) {
  return target.insertMessage({
    from: address(commanderSession),
    to: address(helperSession),
    subject: 'Take over',
    type: 'handoff'
  })
}

function startDispatch() {
  const task = db.createTask({ runId: 'run_legacy_local', spec: 'Do it', taskTitle: 'Build' })
  const { dispatch } = db.createStartingWorkerDispatch({
    creator: { kind: 'session', loftSessionId: commanderSession },
    maxDepth: 10,
    taskId: task.id,
    startOptions: { agent: 'codex' }
  })
  return { taskId: task.id, dispatchId: dispatch.id }
}

const statusOf = (dispatchId: string) => db.getDispatchContextById(dispatchId)?.status

it('returns and commits every observed write when the listener throws', () => {
  let thrown = 0
  setTowerCollabObserver(() => {
    thrown++
    throw new Error('listener failed')
  })
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const mail = handoff()
    expect(db.getMessageById(mail.id)?.subject).toBe('Take over')

    const settled = startDispatch()
    expect(statusOf(settled.dispatchId)).toBe('pending')
    db.markWorkerDispatchReady(settled.dispatchId)
    expect(db.settleWorkerReport({ ...settled, outcome: 'succeeded', result: 'Done' })).toEqual({
      action: 'settled',
      outcome: 'succeeded',
      duplicate: false
    })
    expect(statusOf(settled.dispatchId)).toBe('completed')

    const completed = startDispatch()
    db.markWorkerDispatchReady(completed.dispatchId)
    db.completeDispatch(completed.dispatchId)
    expect(statusOf(completed.dispatchId)).toBe('completed')

    const admitted = db.admitBotRequest({
      rootKey: 'root-1',
      fromBotId: 'bot-commander',
      toBotId: 'bot-helper',
      purpose: 'handoff',
      depth: 1,
      record: '{}',
      message: {
        id: 'msg_admitted',
        from: 'term_a',
        to: 'term_b',
        subject: 'Yours',
        type: 'handoff'
      }
    })
    expect(admitted.kind).toBe('sent')
    expect(db.getBotRequest('msg_admitted')?.to_bot_id).toBe('bot-helper')
    expect(db.getMessageById('msg_admitted')?.subject).toBe('Yours')

    db.reserveBotRequest({
      messageId: 'msg_reserved',
      rootKey: 'root-2',
      fromBotId: 'bot-helper',
      toBotId: 'bot-commander',
      purpose: 'question',
      depth: 1,
      record: '{}'
    })
    const reserved = db.admitReservedBotRequest({
      id: 'msg_reserved',
      from: 'term_a',
      to: 'term_b',
      subject: 'Which?',
      type: 'question'
    })
    expect(reserved.id).toBe('msg_reserved')
    expect(db.getMessageById('msg_reserved')?.type).toBe('question')
    // insert, 2 starts, settle (outer and in-transaction), complete, 2 admits and their 2 inserts.
    expect(thrown).toBe(10)
  } finally {
    error.mockRestore()
  }
})

it('keeps going when resolving, pushing to the tower or saving the marks throws', async () => {
  let failing = true
  const source = await open({
    bots: {
      bots: () => bots,
      groupMemberBot: () => null,
      homeChatBot: (sessionId) => {
        if (failing) {
          throw new Error('lookup failed')
        }
        return homes[sessionId] ?? null
      }
    },
    marks: {
      load: async () => ({ lastItemEventId: 0, playedIds: [] }),
      save: async () => {
        throw new Error('disk full')
      }
    }
  })
  const lost = handoff()
  expect(flush).not.toThrow()
  failing = false
  vi.mocked(tower.publishCollabEvent).mockImplementationOnce(() => {
    throw new Error('window gone')
  })
  const unsent = handoff()
  expect(flush).not.toThrow()
  const played = handoff()
  flush()
  await source.settled()
  expect(db.getMessageById(lost.id)?.id).toBe(lost.id)
  expect(db.getMessageById(unsent.id)?.id).toBe(unsent.id)
  expect(events.map((event) => event.id)).toEqual([played.id])
})

it('plays what an outer transaction committed and nothing of one it rolled back', async () => {
  await open()
  const write = (end: 'COMMIT' | 'ROLLBACK') => {
    const started = startDispatch()
    db.markWorkerDispatchReady(started.dispatchId)
    flush()
    events.length = 0
    db.db.exec('BEGIN')
    const mail = handoff()
    const settled = db.settleWorkerReportInTransaction({
      ...started,
      outcome: 'succeeded',
      result: 'Done'
    })
    expect(settled).toMatchObject({ action: 'settled', duplicate: false })
    // Both writes are observed here, before the outer transaction ends; nothing is read yet.
    expect(events).toEqual([])
    db.db.exec(end)
    flush()
    return { mailId: mail.id, dispatchId: started.dispatchId }
  }

  const rolledBack = write('ROLLBACK')
  expect(db.getMessageById(rolledBack.mailId)).toBeUndefined()
  expect(statusOf(rolledBack.dispatchId)).toBe('dispatched')
  expect(events).toEqual([])

  const committed = write('COMMIT')
  expect(events.map((event) => event.id)).toEqual([
    committed.mailId,
    `result:${committed.dispatchId}`
  ])
})

it('adds no query to a write, and none after it while the office is closed or no window listens', async () => {
  const measure = async (mode: 'closed' | 'no-window' | 'listening') => {
    const target = new OrchestrationDb(':memory:')
    try {
      setTowerCollabObserver(null)
      deferred = []
      lookups = 0
      if (mode !== 'closed') {
        await open({ listening: () => mode === 'listening' })
      }
      const prepare = vi.spyOn(target.db, 'prepare')
      handoff(target)
      const duringWrite = prepare.mock.calls.length
      const queued = deferred.length
      flush()
      return { duringWrite, queued, after: prepare.mock.calls.length - duringWrite, lookups }
    } finally {
      target.close()
    }
  }
  const closed = await measure('closed')
  const noWindow = await measure('no-window')
  const open_ = await measure('listening')

  expect(closed).toMatchObject({ queued: 0, after: 0, lookups: 0 })
  expect(noWindow).toMatchObject({ queued: 0, after: 0, lookups: 0 })
  expect(noWindow.duringWrite).toBe(closed.duringWrite)
  // Listening: the write itself still runs the same statements; the reads come after it.
  expect(open_.duringWrite).toBe(closed.duringWrite)
  expect(open_).toMatchObject({ duringWrite: 6, queued: 1, after: 4, lookups: 2 })
  expect(events).toHaveLength(1)
})
