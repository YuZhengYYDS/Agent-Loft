import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createLoftSessionId } from '../../shared/agent-session/identity/loft-session-address'
import type { TowerCollabEvent } from '../../shared/tower/tower-collab-contract'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import type { BotItemBotActor } from '../bots/bot-items-input'
import { BotItemsStore } from '../bots/bot-items-store'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import {
  createTowerCollabMarksFile,
  TOWER_COLLAB_PLAYED_ID_LIMIT,
  type TowerCollabMarksStorage
} from './collab-marks'
import { setTowerCollabObserver } from './collab-orchestration-hook'
import type { TowerCollabItemReader } from './collab-item-done'
import { TowerCollabSource } from './collab-source'
import { TowerService } from './tower-service'

const NOW = 1796126400000 // 2026-12-01T12:00:00Z
const SQL_TIME = '2026-12-01 10:00:00'
const SQL_TIME_MS = 1796119200000

const commanderSession = createLoftSessionId(() => '11111111-1111-4111-8111-111111111111')
const helperSession = createLoftSessionId(() => '22222222-2222-4222-8222-222222222222')
const outsiderSession = createLoftSessionId(() => '33333333-3333-4333-8333-333333333333')
const GROUP_SEAT = 'bot-group-member-07a20874-394a-4a51-83c1-1568cca30e61'
const address = (sessionId: string) => `agent_loft_session_id:${sessionId}`

const homes: Record<string, string> = {
  [commanderSession]: 'bot-commander',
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
const stores: BotItemsStore[] = []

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
  stores.splice(0).forEach((store) => store.dispose())
  vi.useRealTimers()
})

async function open(
  options: { marks?: TowerCollabMarksStorage; items?: BotItemsStore | null } = {}
): Promise<TowerCollabSource> {
  const store = options.items ?? null
  const reader: TowerCollabItemReader | null = store && {
    get: async (uid) => store.get(uid),
    events: async (uid, afterId, limit) => store.events(uid, afterId, limit),
    list: async (query) => store.list(query)
  }
  const source = await TowerCollabSource.open({
    tower,
    bots: {
      bots: () => bots,
      groupMemberBot: (sessionId) => (sessionId === GROUP_SEAT ? 'bot-helper' : null),
      homeChatBot: (sessionId) => homes[sessionId] ?? null
    },
    listening: () => listening,
    marks: options.marks ?? createTowerCollabMarksFile(marksPath),
    items: async () => reader,
    defer: (run) => deferred.push(run),
    log: () => undefined
  })
  setTowerCollabObserver((observed, observation) => source.observe(observed, observation))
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

it('plays a handoff between two members, resolving a group seat, and drops unresolvable ends', async () => {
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
      kind: 'handoff',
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
    replyTo: handoff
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
    [handoff, 'handoff', SQL_TIME_MS, 'm1', 'm2', 'Please check'],
    ['msg_reserved', 'help-request', SQL_TIME_MS, 'm2', 'm1', 'Which one?'],
    [reply.id, 'result', SQL_TIME_MS, 'm2', 'm1', 'Checked']
  ])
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
    lastItemEventId: 0,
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

it('never throws into the write it observes', async () => {
  setTowerCollabObserver(() => {
    throw new Error('listener failed')
  })
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  try {
    const stored = db.insertMessage({
      from: 'term_a',
      to: 'term_b',
      subject: 'Hi',
      type: 'handoff'
    })
    expect(db.getMessageById(stored.id)?.subject).toBe('Hi')
    expect(startDispatch().dispatchId).toMatch(/^ctx_/)
  } finally {
    error.mockRestore()
  }

  const source = await open({
    marks: {
      load: async () => ({ lastItemEventId: 0, playedIds: [] }),
      save: async () => {
        throw new Error('disk full')
      }
    }
  })
  const { dispatchId } = startDispatch()
  flush()
  await source.settled()
  expect(events.map((event) => event.id)).toEqual([`dispatch:${dispatchId}`])
})

it('observes nothing while no source is open or after it is disposed', async () => {
  startDispatch()
  const source = await open()
  source.dispose()
  startDispatch()
  flush()
  expect(events).toEqual([])
})

const COMMANDER: BotItemBotActor = { kind: 'bot', botId: 'bot-commander', chatId: 'home' }
const HELPER: BotItemBotActor = { kind: 'bot', botId: 'bot-helper', chatId: 'home' }

function itemStore(): BotItemsStore {
  const store = BotItemsStore.open(':memory:')
  stores.push(store)
  return store
}

function addItem(store: BotItemsStore, actor: BotItemBotActor, title: string): string {
  return store.add(
    {
      ownerBotId: actor.botId,
      chatId: actor.chatId,
      source: { kind: 'home', title: null },
      title,
      status: 'working',
      links: []
    },
    actor,
    NOW
  ).uid
}

const notice = (botId: string, uids: string[]) => ({
  botIds: [botId],
  kinds: ['items' as const],
  itemUids: { [botId]: uids }
})

it('plays team-complete for the first done of a commander item only', async () => {
  const store = itemStore()
  const source = await open({ items: store })
  const shipped = addItem(store, COMMANDER, 'Ship the tower')
  const canceled = addItem(store, COMMANDER, 'Old idea')
  const helpers = addItem(store, HELPER, 'Helper work')
  await source.itemsChanged(notice('bot-commander', [shipped, canceled]))
  expect(events).toEqual([])

  store.close(shipped, 'done', undefined, COMMANDER, undefined, NOW + 5000)
  store.ownerStatus({ uids: [canceled], to: 'canceled' }, { kind: 'owner' }, NOW + 5000)
  store.close(helpers, 'done', undefined, HELPER, undefined, NOW + 5000)
  await source.itemsChanged(notice('bot-commander', [shipped, canceled]))
  await source.itemsChanged(notice('bot-helper', [helpers]))
  expect(events).toEqual([
    {
      id: `item:${shipped}:done`,
      kind: 'team-complete',
      at: 1796126405000,
      fromMemberId: 'm1',
      toMemberId: null,
      title: 'Ship the tower',
      evidence: 'bot-item'
    }
  ])

  // Reopened and done again: not a second team-complete, in this run or after a restart.
  store.set(shipped, { status: 'working' }, COMMANDER, NOW + 6000)
  store.close(shipped, 'done', undefined, COMMANDER, undefined, NOW + 7000)
  await source.itemsChanged(notice('bot-commander', [shipped]))
  await source.settled()
  expect(JSON.parse(readFileSync(marksPath, 'utf8'))).toMatchObject({
    playedIds: [`item:${shipped}:done`]
  })
  const restarted = await open({ items: store })
  await restarted.itemsChanged(notice('bot-commander', [shipped]))
  expect(events).toHaveLength(1)
})

it('finds the done item of a notice that names no items, and skips one done before it opened', async () => {
  const store = itemStore()
  const before = addItem(store, COMMANDER, 'Finished earlier')
  store.close(before, 'done', undefined, COMMANDER, undefined, NOW - 60_000)
  const source = await open({ items: store })
  const fresh = addItem(store, COMMANDER, 'Finished now')
  store.close(fresh, 'done', undefined, COMMANDER, undefined, NOW + 1000)
  await source.itemsChanged({ kinds: ['items'] })
  await source.itemsChanged({ kinds: ['workers'] })
  expect(events.map(({ id, at, title }) => [id, at, title])).toEqual([
    [`item:${fresh}:done`, 1796126401000, 'Finished now']
  ])
})

it('plays no team-complete without a commander', async () => {
  const store = itemStore()
  const source = await open({ items: store })
  await tower.apply({ type: 'set-commander', requestId: 'r4', memberId: null })
  const uid = addItem(store, COMMANDER, 'Ship the tower')
  store.close(uid, 'done', undefined, COMMANDER, undefined, NOW + 1000)
  await source.itemsChanged(notice('bot-commander', [uid]))
  expect(events).toEqual([])
})
