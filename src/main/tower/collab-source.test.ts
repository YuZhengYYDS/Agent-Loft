import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createLoftSessionId } from '../../shared/agent-session/identity/loft-session-address'
import type { TowerCollabEvent } from '../../shared/tower/tower-collab-contract'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import {
  createTowerCollabMarksFile,
  TOWER_COLLAB_PLAYED_ID_LIMIT,
  type TowerCollabMarksStorage
} from './collab-marks'
import { setTowerCollabObserver } from './collab-orchestration-hook'
import { TowerCollabSource } from './collab-source'
import { TowerService } from './tower-service'

const NOW = 1796126400000 // 2026-12-01T12:00:00Z
const SQL_TIME = '2026-12-01 10:00:00'
const SQL_TIME_MS = 1796119200000

const commanderSession = createLoftSessionId(() => '11111111-1111-4111-8111-111111111111')
const helperSession = createLoftSessionId(() => '22222222-2222-4222-8222-222222222222')
const outsiderSession = createLoftSessionId(() => '33333333-3333-4333-8333-333333333333')
const commanderSideSession = createLoftSessionId(() => '44444444-4444-4444-8444-444444444444')
const GROUP_SEAT = 'bot-group-member-07a20874-394a-4a51-83c1-1568cca30e61'
const address = (sessionId: string) => `agent_loft_session_id:${sessionId}`

const homes: Record<string, string> = {
  [commanderSession]: 'bot-commander',
  [commanderSideSession]: 'bot-commander',
  [helperSession]: 'bot-helper',
  [outsiderSession]: 'bot-outsider'
}
const bots = [
  { id: 'bot-commander', name: 'Fable' },
  { id: 'bot-helper', name: 'Helper' },
  { id: 'bot-outsider', name: 'Outsider' }
]

const dir = mkdtempSync(join(tmpdir(), 'tower-collab-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

let db: OrchestrationDb
let tower: TowerService
let events: TowerCollabEvent[]
let deferred: (() => void)[]
let marksPath: string
let files = 0
let listening = true

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  db = new OrchestrationDb(':memory:')
  events = []
  deferred = []
  listening = true
  marksPath = join(dir, `marks-${++files}.json`)
  let members = 0
  tower = new TowerService(emptyTowerState(), {
    storage: { save: async () => undefined },
    broadcast: () => undefined,
    newId: () => `m${++members}`
  })
  // m1 is the commander, m2 a second member; bot-outsider is not in the office.
  await tower.apply({
    type: 'add-bot',
    requestId: 'r1',
    hostId: 'local',
    botId: 'bot-commander',
    name: 'Fable'
  })
  await tower.apply({
    type: 'add-bot',
    requestId: 'r2',
    hostId: 'local',
    botId: 'bot-helper',
    name: 'Helper'
  })
  await tower.apply({ type: 'set-commander', requestId: 'r3', memberId: 'm1' })
  vi.spyOn(tower, 'publishCollabEvent').mockImplementation((event) => void events.push(event))
})

afterEach(() => {
  setTowerCollabObserver(null)
  db.close()
  vi.useRealTimers()
})

async function open(options: { marks?: TowerCollabMarksStorage } = {}): Promise<TowerCollabSource> {
  const source = await TowerCollabSource.open({
    tower,
    bots: {
      bots: () => bots,
      groupMemberBot: (sessionId) => (sessionId === GROUP_SEAT ? 'bot-helper' : null),
      homeChatBot: (sessionId) => homes[sessionId] ?? null
    },
    items: async () => null,
    listening: () => listening,
    listeningCycle: () => (listening ? 1 : null),
    marks: options.marks ?? createTowerCollabMarksFile(marksPath),
    defer: (run) => deferred.push(run),
    log: () => undefined
  })
  setTowerCollabObserver({
    wanted: () => listening,
    observe: (observed, observation) => source.observe(observed, observation)
  })
  return source
}

const flush = () => deferred.splice(0).forEach((run) => run())

function startDispatch(session = commanderSession, title = 'Build the page') {
  const task = db.createTask({ runId: 'run_legacy_local', spec: 'Do it', taskTitle: title })
  const { dispatch } = db.createStartingWorkerDispatch({
    creator: { kind: 'session', loftSessionId: session },
    maxDepth: 10,
    taskId: task.id,
    startOptions: { agent: 'codex' }
  })
  db.db
    .prepare('UPDATE dispatch_contexts SET created_at = ? WHERE id = ?')
    .run(SQL_TIME, dispatch.id)
  return { taskId: task.id, dispatchId: dispatch.id }
}

function stamp(messageId: string): void {
  db.db.prepare('UPDATE messages SET created_at = ? WHERE id = ?').run(SQL_TIME, messageId)
}

it('plays a dispatch from the commander to nobody, and its result back to the commander once', async () => {
  await open()
  const { taskId, dispatchId } = startDispatch()
  flush()
  expect(events).toEqual([
    {
      id: `dispatch:${dispatchId}`,
      kind: 'dispatch',
      at: SQL_TIME_MS,
      fromMemberId: 'm1',
      toMemberId: null,
      title: 'Build the page',
      evidence: 'orchestration-message'
    }
  ])

  db.markWorkerDispatchReady(dispatchId)
  const report = { taskId, dispatchId, outcome: 'succeeded' as const, result: 'Done' }
  expect(db.settleWorkerReport(report)).toMatchObject({ action: 'settled', duplicate: false })
  expect(db.settleWorkerReport(report)).toMatchObject({ action: 'settled', duplicate: true })
  flush()
  expect(events.slice(1)).toEqual([
    {
      id: `result:${dispatchId}`,
      kind: 'result',
      at: NOW,
      fromMemberId: null,
      toMemberId: 'm1',
      title: 'Build the page',
      evidence: 'orchestration-message'
    }
  ])
})

it('plays a completed dispatch as a result, and not again when it was already settled', async () => {
  const source = await open()
  const { dispatchId } = startDispatch()
  db.markWorkerDispatchReady(dispatchId)
  db.completeDispatch(dispatchId)
  flush()
  expect(events.map((event) => [event.id, event.at, event.toMemberId])).toEqual([
    [`dispatch:${dispatchId}`, SQL_TIME_MS, null],
    [`result:${dispatchId}`, NOW, 'm1']
  ])

  // A restart without marks: completing the settled dispatch again an hour later is not a new result.
  await source.settled()
  rmSync(marksPath)
  await open()
  vi.setSystemTime(NOW + 3_600_000)
  db.completeDispatch(dispatchId)
  flush()
  expect(events).toHaveLength(2)
})

it('drops a dispatch whose creator is not a member, and one the write rolled back', async () => {
  await open()
  startDispatch(outsiderSession)
  db.db.exec('SAVEPOINT outer_write')
  db.insertMessage({
    from: address(commanderSession),
    to: address(helperSession),
    subject: 'Take over',
    type: 'handoff'
  })
  db.db.exec('ROLLBACK TO outer_write')
  db.db.exec('RELEASE outer_write')
  flush()
  expect(events).toEqual([])
})

it('plays a help request to the commander and nothing for a refused escalation', async () => {
  await open()
  const run = db.createRun({
    objective: 'Ship',
    coordinatorHandle: null,
    coordinatorPaneKey: null,
    coordinatorOrcaSessionId: commanderSession
  })
  const asked = db.insertMessage({
    from: 'term_worker',
    to: `run:${run.id}`,
    runId: run.id,
    subject: 'Which branch?',
    type: 'escalation'
  })
  stamp(asked.id)
  const refused = db.insertMessage({
    from: 'term_worker',
    to: `run:${run.id}`,
    runId: run.id,
    subject: 'Blocked',
    type: 'escalation'
  })
  expect(
    db.convertLifecycleMessageToRejection(refused.id, 'inactive_dispatch', 'settled')?.type
  ).toBe('status')
  flush()
  expect(events).toEqual([
    {
      id: asked.id,
      kind: 'help-request',
      at: SQL_TIME_MS,
      fromMemberId: null,
      toMemberId: 'm1',
      title: 'Which branch?',
      evidence: 'orchestration-message'
    }
  ])
})

it('plays a handoff from the commander to a member as a dispatch, resolving a group seat, and drops unresolvable ends', async () => {
  await open()
  const handoff = db.insertMessage({
    from: address(commanderSession),
    to: address(GROUP_SEAT),
    subject: 'Take the review',
    type: 'handoff'
  })
  stamp(handoff.id)
  db.insertMessage({ from: 'term_a', to: 'term_b', subject: 'Yours', type: 'handoff' })
  db.insertMessage({ from: 'term_a', to: 'dispatch:ctx_x', subject: 'Help', type: 'question' })
  db.insertMessage({
    from: address(commanderSession),
    to: address(helperSession),
    subject: 'FYI',
    type: 'status'
  })
  flush()
  expect(events).toEqual([
    {
      id: handoff.id,
      kind: 'dispatch',
      at: SQL_TIME_MS,
      fromMemberId: 'm1',
      toMemberId: 'm2',
      title: 'Take the review',
      evidence: 'orchestration-message'
    }
  ])
})

function botRequest(
  purpose: 'handoff' | 'question',
  fromBotId: string | null,
  toBotId: string,
  record: Record<string, unknown> = {}
) {
  const admission = db.admitBotRequest({
    rootKey: `root-${fromBotId}-${toBotId}-${purpose}-${JSON.stringify(record)}`,
    fromBotId,
    toBotId,
    purpose,
    depth: 1,
    record: JSON.stringify(record),
    // A worker's terminal handle on purpose: only the bot_requests row names the two bots.
    message: {
      from: 'term_sender',
      to: address(helperSession),
      subject: 'Please check',
      type: purpose
    }
  })
  if (admission.kind !== 'sent') {
    throw new Error('not sent')
  }
  stamp(admission.message.id)
  return admission.message.id
}

it('plays bot-to-bot mail from its request row, and the reply as the result of the reverse pair', async () => {
  await open()
  const handoff = botRequest('handoff', 'bot-commander', 'bot-helper')
  db.reserveBotRequest({
    messageId: 'msg_reserved',
    rootKey: 'root-reserved',
    fromBotId: 'bot-helper',
    toBotId: 'bot-commander',
    purpose: 'question',
    depth: 1,
    record: '{}'
  })
  db.admitReservedBotRequest({
    id: 'msg_reserved',
    from: address(helperSession),
    to: address(commanderSession),
    subject: 'Which one?',
    type: 'question'
  })
  stamp('msg_reserved')
  const reply = db.insertMessage({
    from: address(helperSession),
    to: address(commanderSession),
    subject: 'Checked',
    replyTo: handoff,
    payload: JSON.stringify({ requestId: handoff, botAnswer: {} })
  })
  stamp(reply.id)
  flush()
  expect(
    events.map(({ id, kind, at, fromMemberId, toMemberId, title }) => [
      id,
      kind,
      at,
      fromMemberId,
      toMemberId,
      title
    ])
  ).toEqual([
    [handoff, 'dispatch', SQL_TIME_MS, 'm1', 'm2', 'Please check'],
    ['msg_reserved', 'help-request', SQL_TIME_MS, 'm2', 'm1', 'Which one?'],
    [reply.id, 'result', SQL_TIME_MS, 'm2', 'm1', 'Checked']
  ])
})

it('names a handoff a dispatch only when the current commander sends it to another member', async () => {
  await open()
  await tower.apply({
    type: 'add-bot',
    requestId: 'r4',
    hostId: 'local',
    botId: 'bot-outsider',
    name: 'Outsider'
  })
  const sessions = { m1: commanderSession, m2: helperSession, m3: outsiderSession }
  const botIds = { m1: 'bot-commander', m2: 'bot-helper', m3: 'bot-outsider' }
  type Member = keyof typeof sessions
  let sent = 0
  const kinds = (from: Member, to: Member | 'worker', type: 'handoff' | 'question' = 'handoff') => {
    events.length = 0
    const plain = db.insertMessage({
      from: address(sessions[from]),
      to: to === 'worker' ? 'dispatch:ctx_x' : address(sessions[to]),
      subject: 'Yours',
      type
    })
    const ids = [plain.id]
    if (to !== 'worker') {
      const admission = db.admitBotRequest({
        rootKey: `root-${++sent}`,
        fromBotId: botIds[from],
        toBotId: botIds[to],
        purpose: type,
        depth: 1,
        record: '{}',
        message: { from: 'term_sender', to: address(sessions[to]), subject: 'Yours', type }
      })
      ids.push(admission.kind === 'sent' ? admission.message.id : 'not sent')
    }
    flush()
    expect(events.map((event) => event.id)).toEqual(ids)
    return events.map((event) => event.kind)
  }
  expect(kinds('m1', 'm2')).toEqual(['dispatch', 'dispatch'])
  expect(kinds('m2', 'm1')).toEqual(['handoff', 'handoff'])
  expect(kinds('m2', 'm3')).toEqual(['handoff', 'handoff'])
  expect(kinds('m1', 'worker')).toEqual(['handoff'])
  expect(kinds('m1', 'm2', 'question')).toEqual(['help-request', 'help-request'])

  await tower.apply({ type: 'set-commander', requestId: 'r5', memberId: 'm2' })
  expect(kinds('m1', 'm3')).toEqual(['handoff', 'handoff'])
  expect(kinds('m2', 'm3')).toEqual(['dispatch', 'dispatch'])

  await tower.apply({ type: 'set-commander', requestId: 'r6', memberId: null })
  expect(tower.getState().commanderMemberId).toBeNull()
  expect(kinds('m2', 'm3')).toEqual(['handoff', 'handoff'])
})

it('drops bot mail sent by a worker, a paired computer, no bot, or to a bot outside the office', async () => {
  await open()
  const fromWorker = botRequest('handoff', 'bot-commander', 'bot-helper', { fromWorker: true })
  botRequest('handoff', null, 'bot-helper', { fromPairedComputer: 'Studio' })
  botRequest('question', null, 'bot-helper')
  botRequest('handoff', 'bot-commander', 'bot-outsider')
  botRequest('question', 'bot-outsider', 'bot-helper')
  // A reply to a worker's request ends at the worker.
  db.insertMessage({
    from: address(helperSession),
    to: 'term_sender',
    subject: 'Done',
    replyTo: fromWorker
  })
  flush()
  expect(events).toEqual([])
})

it('plays the same fact once: a repeat in one run, and after a restart with the marks file', async () => {
  const first = await open()
  const { dispatchId } = startDispatch()
  flush()
  first.observe(db, { kind: 'dispatch', dispatchId })
  flush()
  expect(events.map((event) => event.id)).toEqual([`dispatch:${dispatchId}`])
  await first.settled()
  expect(JSON.parse(readFileSync(marksPath, 'utf8'))).toEqual({
    version: 1,
    itemEventCursor: 0,
    playedIds: [`dispatch:${dispatchId}`]
  })

  const restarted = await open()
  restarted.observe(db, { kind: 'dispatch', dispatchId })
  flush()
  expect(events).toHaveLength(1)

  // A corrupt marks file is no marks: the source still opens and plays.
  writeFileSync(marksPath, '{"version":1,"playedIds":')
  const clean = await open()
  clean.observe(db, { kind: 'dispatch', dispatchId })
  flush()
  expect(events.map((event) => event.id)).toEqual([
    `dispatch:${dispatchId}`,
    `dispatch:${dispatchId}`
  ])
})

it('remembers only the last played ids', async () => {
  const source = await open()
  for (let index = 0; index <= TOWER_COLLAB_PLAYED_ID_LIMIT; index++) {
    db.insertMessage({
      id: `msg_${index}`,
      from: address(commanderSession),
      to: address(helperSession),
      subject: 'Next',
      type: 'handoff'
    })
  }
  flush()
  await source.settled()
  const { playedIds: saved }: { playedIds: string[] } = JSON.parse(readFileSync(marksPath, 'utf8'))
  expect(saved).toHaveLength(256)
  expect([saved[0], saved.at(-1)]).toEqual(['msg_1', 'msg_256'])
})

it('observes nothing while no source is open or after it is disposed', async () => {
  startDispatch()
  const source = await open()
  source.dispose()
  startDispatch()
  flush()
  expect(events).toEqual([])
})

it('plays nothing and marks nothing for mail whose two ends are the same member', async () => {
  const source = await open()
  // The commander hands its own work to another of its chats.
  db.insertMessage({
    from: address(commanderSession),
    to: address(commanderSideSession),
    subject: 'Mine again',
    type: 'handoff'
  })
  db.insertMessage({
    from: address(commanderSideSession),
    to: address(commanderSession),
    subject: 'Which one?',
    type: 'question'
  })
  botRequest('handoff', 'bot-helper', 'bot-helper')
  botRequest('question', 'bot-commander', 'bot-commander')
  flush()
  expect(events).toEqual([])
  await source.settled()
  expect(JSON.parse(readFileSync(marksPath, 'utf8'))).toEqual({
    version: 1,
    itemEventCursor: 0,
    playedIds: []
  })

  // Two different members, and one end outside the office, still play.
  const between = botRequest('handoff', 'bot-helper', 'bot-commander')
  const { dispatchId } = startDispatch(commanderSideSession)
  flush()
  expect(events.map(({ id, fromMemberId, toMemberId }) => [id, fromMemberId, toMemberId])).toEqual([
    [between, 'm2', 'm1'],
    [`dispatch:${dispatchId}`, 'm1', null]
  ])
})
