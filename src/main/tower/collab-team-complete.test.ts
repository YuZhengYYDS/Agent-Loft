import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { TowerCollabEvent } from '../../shared/tower/tower-collab-contract'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import type { TowerState } from '../../shared/tower/tower-state-contract'
import type { BotItemBotActor } from '../bots/bot-items-input'
import { BotItemsStore } from '../bots/bot-items-store'
import SyncDatabase from '../sqlite/sync-database'
import type { TowerCollabItemReader } from './collab-item-done'
import { createTowerCollabMarksFile, type TowerCollabMarksStorage } from './collab-marks'
import { TowerCollabSource } from './collab-source'
import { TowerService } from './tower-service'

// The real item store, the real source and a real marks file. Bot A is member m1, bot B is m2.
const A: BotItemBotActor = { kind: 'bot', botId: 'bot-a', chatId: 'home-a' }
const B: BotItemBotActor = { kind: 'bot', botId: 'bot-b', chatId: 'home-b' }
const OWNER = { kind: 'owner' } as const
const ITEMS_NOTICE = { kinds: ['items'] } as const

let dir: string
let marksPath: string
let store: BotItemsStore
let raw: SyncDatabase
let tower: TowerService
let clock: number
let events: TowerCollabEvent[]
let logs: string[]
let listening: boolean
let reads: { lastEventId: number; doneEvents: number }
let failReads: boolean
/** Holds a batch between its read and its return. */
let gate: { reached: () => void; released: Promise<void> } | null
let sources: TowerCollabSource[]

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tower-team-complete-'))
  marksPath = join(dir, 'tower-collab-marks.json')
  store = BotItemsStore.open(join(dir, 'bot-items.sqlite'))
  raw = new SyncDatabase(join(dir, 'bot-items.sqlite'), { timeout: 5000 })
  events = []
  logs = []
  sources = []
  listening = true
  failReads = false
  gate = null
  reads = { lastEventId: 0, doneEvents: 0 }
  clock = 500
  tower = await office(emptyTowerState())
  await tower.apply({
    type: 'add-bot',
    requestId: 'r1',
    hostId: 'local',
    botId: 'bot-a',
    name: 'A'
  })
  await tower.apply({
    type: 'add-bot',
    requestId: 'r2',
    hostId: 'local',
    botId: 'bot-b',
    name: 'B'
  })
  // Commander A's term starts at 1000.
  clock = 1000
  await tower.apply({ type: 'set-commander', requestId: 'r3', memberId: 'm1' })
})

afterEach(async () => {
  // A marks write still under way would land in a removed folder.
  await Promise.all(sources.map((source) => source.settled()))
  sources.forEach((source) => source.dispose())
  raw.close()
  store.dispose()
  rmSync(dir, { recursive: true, force: true })
})

async function office(state: TowerState): Promise<TowerService> {
  let members = 0
  const service = new TowerService(state, {
    storage: { save: async () => undefined },
    broadcast: () => undefined,
    now: () => clock,
    newId: () => `m${++members}`
  })
  service.publishCollabEvent = (event) => void events.push(event)
  return service
}

const reader: TowerCollabItemReader = {
  lastEventId: async () => {
    reads.lastEventId++
    if (failReads) {
      throw new Error('items unreadable')
    }
    return store.lastEventId()
  },
  doneEvents: async (afterId, throughId, limit) => {
    reads.doneEvents++
    const rows = store.doneEvents(afterId, throughId, limit)
    if (gate) {
      gate.reached()
      await gate.released
    }
    return rows
  }
}

async function open(marks?: TowerCollabMarksStorage): Promise<TowerCollabSource> {
  const source = await TowerCollabSource.open({
    tower,
    bots: { bots: () => [], groupMemberBot: () => null, homeChatBot: () => null },
    marks: marks ?? createTowerCollabMarksFile(marksPath),
    items: async () => reader,
    listening: () => listening,
    log: (message, detail) => void logs.push(`${message} ${String(detail)}`)
  })
  sources.push(source)
  return source
}

function add(actor: BotItemBotActor, title: string, at = 100): string {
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
    at
  ).uid
}

function done(uid: string, actor: BotItemBotActor, at: number): number {
  return store.close(uid, 'done', undefined, actor, undefined, at).eventId!
}

function reopen(uid: string, at: number): number {
  return store.ownerStatus({ uids: [uid], to: 'working' }, OWNER, at).items[0].eventId!
}

function giveTo(uid: string, actor: BotItemBotActor, at: number): number {
  const target = { kind: 'bot', botId: actor.botId, name: null, chatId: actor.chatId } as const
  return store.reassign(uid, target, OWNER, {}, at).eventId!
}

/** The next item event gets this id. */
function nextEventId(id: number): void {
  raw.prepare(`UPDATE sqlite_sequence SET seq = ? WHERE name = 'item_events'`).run(id - 1)
}

const played = () => events.map(({ id, at, fromMemberId }) => [id, at, fromMemberId])
const marks = () => JSON.parse(readFileSync(marksPath, 'utf8'))

it('A: a done by an ordinary bot never plays, not at the reopen after the task went to the commander; only a new done owned by the commander does', async () => {
  const task = add(B, 'Draft the notes')
  const source = await open()
  nextEventId(101)
  expect(done(task, B, 2101)).toBe(101)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([])

  expect(reopen(task, 2102)).toBe(102)
  expect(giveTo(task, A, 2103)).toBe(103)
  expect(store.get(task)?.ownerBotId).toBe('bot-a')
  await source.itemsChanged({ kinds: ['items'], botIds: ['bot-a'], itemUids: { 'bot-a': [task] } })
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([])

  expect(done(task, A, 2104)).toBe(104)
  await source.itemsChanged(ITEMS_NOTICE)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(events).toEqual([
    {
      id: 'item:1:done:104',
      kind: 'team-complete',
      at: 2104,
      fromMemberId: 'm1',
      toMemberId: null,
      title: 'Draft the notes',
      evidence: 'bot-item'
    }
  ])
  await source.settled()
  expect(marks()).toEqual({ version: 1, itemEventCursor: 104, playedIds: ['item:1:done:104'] })
})

it('A: a done before its bot became commander does not play at the reopen; its next done does', async () => {
  const task = add(B, 'Before the promotion')
  const source = await open()
  nextEventId(101)
  done(task, B, 2101)
  await source.itemsChanged(ITEMS_NOTICE)
  clock = 3000
  await tower.apply({ type: 'set-commander', requestId: 'r4', memberId: 'm2' })
  expect(reopen(task, 3102)).toBe(102)
  await source.itemsChanged({ kinds: ['items'], botIds: ['bot-b'], itemUids: { 'bot-b': [task] } })
  expect(played()).toEqual([])
  expect(done(task, B, 3103)).toBe(103)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([['item:1:done:103', 3103, 'm2']])
})

it('goes by the owner as of the done event, not by who holds the item when it is read', async () => {
  const mine = add(A, 'Done by the commander, then given away')
  const theirs = add(B, 'Done by B, then given to the commander')
  const source = await open()
  nextEventId(101)
  done(mine, A, 2101)
  done(theirs, B, 2102)
  reopen(mine, 2103)
  reopen(theirs, 2104)
  giveTo(mine, B, 2105)
  giveTo(theirs, A, 2106)
  expect([store.get(mine)?.ownerBotId, store.get(theirs)?.ownerBotId]).toEqual(['bot-b', 'bot-a'])
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([['item:1:done:101', 2101, 'm1']])

  // Given back and forth: each done counts for whoever held the item at that event.
  done(mine, B, 2107)
  done(theirs, A, 2108)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([
    ['item:1:done:101', 2101, 'm1'],
    ['item:2:done:108', 2108, 'm1']
  ])
})

it('B: two commander tasks done at 101 and 102 play once each, whichever notice comes first', async () => {
  const a = add(A, 'Task a')
  const b = add(A, 'Task b')
  const source = await open()
  nextEventId(101)
  done(a, A, 2101)
  done(b, A, 2102)
  await source.itemsChanged({ kinds: ['items'], botIds: ['bot-a'], itemUids: { 'bot-a': [b] } })
  await source.itemsChanged({ kinds: ['items'], botIds: ['bot-a'], itemUids: { 'bot-a': [a] } })
  await source.itemsChanged({ kinds: ['items'], botIds: ['bot-a'], itemUids: { 'bot-a': [a, b] } })
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([
    ['item:1:done:101', 2101, 'm1'],
    ['item:2:done:102', 2102, 'm1']
  ])
  expect(events.map((event) => event.title)).toEqual(['Task a', 'Task b'])
  await source.settled()
  expect(marks().itemEventCursor).toBe(102)
})

it('plays all 21 items done before one read, and a done at event id 5001', async () => {
  const uids = Array.from({ length: 21 }, (_unused, index) => add(A, `Task ${index + 1}`))
  const busy = add(A, 'Busy')
  const source = await open()
  uids.forEach((uid, index) => done(uid, A, 2000 + index))
  await source.itemsChanged(ITEMS_NOTICE)
  expect(events).toHaveLength(21)
  expect(played()[0]).toEqual(['item:1:done:23', 2000, 'm1'])
  expect(played()[20]).toEqual(['item:21:done:43', 2020, 'm1'])

  nextEventId(5001)
  expect(done(busy, A, 6000)).toBe(5001)
  await source.itemsChanged({ kinds: ['items'], botIds: ['bot-a'], itemUids: { 'bot-a': [busy] } })
  expect(played()[21]).toEqual(['item:22:done:5001', 6000, 'm1'])
  await source.settled()
  expect(marks().itemEventCursor).toBe(5001)
})

it('reads a backlog bigger than one batch to the end, in order, with other events in between', async () => {
  const uids = Array.from({ length: 450 }, (_unused, index) => add(A, `Task ${index + 1}`))
  const source = await open()
  uids.forEach((uid, index) => {
    store.comment(uid, 'Nearly there', A, [], 3000 + index)
    done(uid, A, 3000 + index)
  })
  await source.itemsChanged(ITEMS_NOTICE)
  // 450 made events, then a comment and a done per item: the dones are 452, 454, ... 1350.
  expect(events).toHaveLength(450)
  expect(events.map((event) => event.id)).toEqual(
    Array.from({ length: 450 }, (_unused, index) => `item:${index + 1}:done:${452 + index * 2}`)
  )
  expect(played()[449]).toEqual(['item:450:done:1350', 3449, 'm1'])
  // Batches of 200, 200 and 50, and one more look for anything newer.
  expect(reads).toEqual({ lastEventId: 3, doneEvents: 3 })
  await source.settled()
  expect(marks().itemEventCursor).toBe(1350)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(events).toHaveLength(450)
})

it('plays nothing for a cancel, a reopen, a reassignment, a comment, or a done of an item handed to the owner', async () => {
  const canceled = add(A, 'Canceled')
  const handed = add(A, 'Handed to the owner')
  const source = await open()
  store.close(canceled, 'canceled', 'Not needed', A, undefined, 2001)
  reopen(canceled, 2002)
  store.comment(canceled, 'Looking again', A, [], 2003)
  giveTo(canceled, B, 2004)
  store.reassign(handed, { kind: 'owner' }, A, {}, 2005)
  const last = store.ownerStatus({ uids: [handed], to: 'done' }, OWNER, 2006).items[0].eventId!
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([])
  expect(logs).toEqual([])
  await source.settled()
  expect(marks()).toEqual({ version: 1, itemEventCursor: last, playedIds: [] })
})

it('does not play a done from before the term, and a new commander only from the change on', async () => {
  const early = add(A, 'Before the term')
  const kept = add(A, 'In the term of A')
  const waiting = add(B, 'B before its term')
  const later = add(B, 'B in its term')
  const late = add(A, 'A after its term')
  const source = await open()
  done(early, A, 999)
  done(kept, A, 1000)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([['item:2:done:7', 1000, 'm1']])

  // Written while A is in post and read only after B took over at 5000.
  done(waiting, B, 4999)
  clock = 5000
  await tower.apply({ type: 'set-commander', requestId: 'r4', memberId: 'm2' })
  expect(tower.getState().commanderSince).toBe(5000)
  done(later, B, 5000)
  done(late, A, 5001)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([
    ['item:2:done:7', 1000, 'm1'],
    ['item:4:done:9', 5000, 'm2']
  ])
})

it('celebrates nothing and reads nothing while the term has no recorded start, no commander, or no window', async () => {
  const first = add(A, 'First')
  const second = add(A, 'Second')
  const third = add(A, 'Third')
  // A tower stored before commanderSince: A is in post, the start of its term is not on record.
  tower = await office({ ...tower.getState(), commanderSince: null })
  const source = await open()
  reads = { lastEventId: 0, doneEvents: 0 }
  done(first, A, 2001)
  await source.itemsChanged(ITEMS_NOTICE)

  clock = 3000
  await tower.apply({ type: 'set-commander', requestId: 'r4', memberId: null })
  await source.itemsChanged(ITEMS_NOTICE)

  // The owner names A again: its term starts now, and the done before it stays unplayed.
  clock = 4000
  await tower.apply({ type: 'set-commander', requestId: 'r5', memberId: 'm1' })
  listening = false
  done(second, A, 4001)
  await source.itemsChanged(ITEMS_NOTICE)
  await source.itemsChanged({ kinds: ['chats'] })
  expect(reads).toEqual({ lastEventId: 0, doneEvents: 0 })
  expect(played()).toEqual([])

  // A window is back: what was done while none listened is never played.
  listening = true
  await source.listeningChanged(true)
  done(third, A, 4002)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([['item:3:done:6', 4002, 'm1']])
})

it('stops when the last window leaves during a read: the batch in flight is dropped, nothing more is read, and a window coming back starts at the newest event', async () => {
  const source = await open()
  await source.settled()
  expect(marks()).toEqual({ version: 1, itemEventCursor: 0, playedIds: [] })
  const inFlight = add(A, 'In flight', 1100)
  expect(done(inFlight, A, 1200)).toBe(2)

  let release = (): void => undefined
  const reached = new Promise<void>((resolve) => {
    gate = { reached: resolve, released: new Promise((free) => (release = free)) }
  })
  const reading = source.itemsChanged(ITEMS_NOTICE)
  await reached
  // doneEvents(0, 2) has read event 2 and has not returned it yet.
  listening = false
  void source.listeningChanged(false)
  gate = null
  expect(done(add(A, 'After the window left', 1300), A, 1400)).toBe(4)
  release()
  await reading
  await source.settled()
  expect(played()).toEqual([])
  expect(reads).toEqual({ lastEventId: 2, doneEvents: 1 })
  expect(marks()).toEqual({ version: 1, itemEventCursor: 0, playedIds: [] })

  // Still nobody: a notice reads nothing.
  expect(done(add(A, 'Unwatched', 1500), A, 1600)).toBe(6)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(reads).toEqual({ lastEventId: 2, doneEvents: 1 })
  expect(marks().itemEventCursor).toBe(0)

  // A window is back: the cursor starts over at event 6 and none of the three is ever played.
  listening = true
  await source.listeningChanged(true)
  await source.settled()
  expect(marks()).toEqual({ version: 1, itemEventCursor: 6, playedIds: [] })
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([])
  expect(done(add(A, 'Watched', 1700), A, 1800)).toBe(8)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([['item:4:done:8', 1800, 'm1']])
  await source.settled()
  expect(marks()).toEqual({ version: 1, itemEventCursor: 8, playedIds: ['item:4:done:8'] })
})

/** Event 2 is read and held; `leave` runs; event 4 is written; `comeBack` runs; the read is let go; event 6 is written. */
async function heldRead(
  source: TowerCollabSource,
  leave: () => void,
  comeBack: () => void
): Promise<void> {
  expect(done(add(A, 'Held', 1100), A, 1200)).toBe(2)
  let release = (): void => undefined
  const reached = new Promise<void>((resolve) => {
    gate = { reached: resolve, released: new Promise((free) => (release = free)) }
  })
  const reading = source.itemsChanged(ITEMS_NOTICE)
  await reached
  gate = null
  leave()
  expect(done(add(A, 'While held', 1300), A, 1400)).toBe(4)
  comeBack()
  release()
  await reading
  await source.settled()
  expect(done(add(A, 'After', 1500), A, 1600)).toBe(6)
  await source.itemsChanged(ITEMS_NOTICE)
  await source.settled()
}

it('drops a read held while the office was closed and opened again: only what came after the window returned plays', async () => {
  const source = await open()
  await heldRead(
    source,
    () => {
      listening = false
      void source.listeningChanged(false)
    },
    () => {
      listening = true
      void source.listeningChanged(true)
    }
  )
  expect(played()).toEqual([['item:3:done:6', 1600, 'm1']])
  expect(marks()).toEqual({ version: 1, itemEventCursor: 6, playedIds: ['item:3:done:6'] })
})

it('plays all of a held read when another window kept listening the whole time', async () => {
  const source = await open()
  // One of two windows leaves and returns: the count never reaches zero, so nothing is announced.
  const nothing = (): void => undefined
  await heldRead(source, nothing, nothing)
  expect(played()).toEqual([
    ['item:1:done:2', 1200, 'm1'],
    ['item:2:done:4', 1400, 'm1'],
    ['item:3:done:6', 1600, 'm1']
  ])
})

it('takes the newest event when the window returns, not when a held read ends: what is done after the return plays', async () => {
  const source = await open()
  expect(done(add(A, 'Held', 1100), A, 1200)).toBe(2)
  let release = (): void => undefined
  const reached = new Promise<void>((resolve) => {
    gate = { reached: resolve, released: new Promise((free) => (release = free)) }
  })
  const reading = source.itemsChanged(ITEMS_NOTICE)
  await reached
  gate = null
  listening = false
  void source.listeningChanged(false)
  listening = true
  void source.listeningChanged(true)
  // The baseline is taken while the old read is still held.
  await vi.waitFor(() => expect(marks().itemEventCursor).toBe(2))
  expect(done(add(A, 'After the return', 1300), A, 1400)).toBe(4)
  release()
  await reading
  await source.itemsChanged(ITEMS_NOTICE)
  await source.settled()
  expect(played()).toEqual([['item:2:done:4', 1400, 'm1']])
})

it('starts over at the newest event at the first notice after a gap when nothing told it a window came back', async () => {
  const source = await open()
  listening = false
  expect(done(add(A, 'Unwatched', 1100), A, 1200)).toBe(2)
  await source.itemsChanged(ITEMS_NOTICE)
  listening = true
  expect(done(add(A, 'First after the gap', 1300), A, 1400)).toBe(4)
  await source.itemsChanged(ITEMS_NOTICE)
  await source.settled()
  expect(played()).toEqual([])
  expect(marks()).toEqual({ version: 1, itemEventCursor: 4, playedIds: [] })
  expect(done(add(A, 'Next', 1500), A, 1600)).toBe(6)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([['item:3:done:6', 1600, 'm1']])
})

it('restart with a window already listening: nothing replays, nothing recorded while it ran is lost, and nothing from while it was closed plays', async () => {
  const a = add(A, 'Task a')
  const b = add(A, 'Task b')
  const c = add(A, 'Task c')
  let source = await open()
  nextEventId(101)
  done(a, A, 2101)
  await source.itemsChanged(ITEMS_NOTICE)
  await source.settled()
  source.dispose()
  expect(marks().itemEventCursor).toBe(101)

  // b is recorded while nothing runs: the cursor left on disk is not where the new run starts.
  done(b, A, 2102)
  source = await open()
  await source.settled()
  expect(marks().itemEventCursor).toBe(102)
  done(c, A, 2103)
  await source.itemsChanged({ kinds: ['items'], botIds: ['bot-a'], itemUids: { 'bot-a': [c] } })
  await source.itemsChanged({ kinds: ['items'], botIds: ['bot-a'], itemUids: { 'bot-a': [a, b] } })
  await source.settled()
  source.dispose()

  source = await open()
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([
    ['item:1:done:101', 2101, 'm1'],
    ['item:3:done:103', 2103, 'm1']
  ])
  expect(marks()).toEqual({
    version: 1,
    itemEventCursor: 103,
    playedIds: ['item:1:done:101', 'item:3:done:103']
  })
})

it('restart with an old cursor and no window: the first window to arrive starts at the newest event', async () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((name) => add(A, `Task ${name}`))
  let source = await open()
  nextEventId(101)
  done(a, A, 2101)
  await source.itemsChanged(ITEMS_NOTICE)
  await source.settled()
  source.dispose()

  listening = false
  done(b, A, 2102)
  source = await open()
  reads = { lastEventId: 0, doneEvents: 0 }
  done(c, A, 2103)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(reads).toEqual({ lastEventId: 0, doneEvents: 0 })
  expect(marks().itemEventCursor).toBe(101)

  listening = true
  await source.listeningChanged(true)
  // One read of the newest event id, and no other read before it.
  expect(reads).toEqual({ lastEventId: 1, doneEvents: 0 })
  await source.settled()
  expect(marks().itemEventCursor).toBe(103)
  done(d, A, 2104)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([
    ['item:1:done:101', 2101, 'm1'],
    ['item:4:done:104', 2104, 'm1']
  ])
})

it('one done with no window, a window arrives, a second done: only the second plays', async () => {
  const first = add(A, 'With nobody listening')
  const second = add(A, 'With a window listening')
  const source = await open()
  listening = false
  await source.listeningChanged(false)
  nextEventId(101)
  done(first, A, 2101)
  await source.itemsChanged(ITEMS_NOTICE)
  listening = true
  await source.listeningChanged(true)
  done(second, A, 2102)
  await source.itemsChanged(ITEMS_NOTICE)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([['item:2:done:102', 2102, 'm1']])
  await source.settled()
  expect(marks()).toEqual({ version: 1, itemEventCursor: 102, playedIds: ['item:2:done:102'] })
})

it('a first start, a missing cursor and a corrupt marks file all begin at the newest event and play nothing older', async () => {
  const old = add(A, 'Old')
  const next = add(A, 'Next')
  const last = add(A, 'Last')
  nextEventId(101)
  done(old, A, 2101)
  let source = await open()
  await source.settled()
  expect(marks()).toEqual({ version: 1, itemEventCursor: 101, playedIds: [] })
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([])
  source.dispose()

  // A marks file from before the cursor: its played ids are kept.
  writeFileSync(marksPath, '{"version":1,"playedIds":["msg_1"]}')
  done(next, A, 2102)
  source = await open()
  await source.itemsChanged(ITEMS_NOTICE)
  await source.settled()
  expect(played()).toEqual([])
  expect(marks()).toEqual({ version: 1, itemEventCursor: 102, playedIds: ['msg_1'] })
  source.dispose()

  writeFileSync(marksPath, '{"version":1,"itemEventCursor":7,"playedIds":')
  source = await open()
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([])
  done(last, A, 2103)
  await source.itemsChanged(ITEMS_NOTICE)
  await source.settled()
  expect(played()).toEqual([['item:3:done:103', 2103, 'm1']])
  expect(marks()).toEqual({ version: 1, itemEventCursor: 103, playedIds: ['item:3:done:103'] })
})

it('a failing read or marks write never rejects, plays nothing it could not mark, and catches up later', async () => {
  const a = add(A, 'Task a')
  const b = add(A, 'Task b')
  let failSaves = false
  const file = createTowerCollabMarksFile(marksPath)
  const source = await open({
    load: () => file.load(),
    save: async (saved) => {
      if (failSaves) {
        throw new Error('disk full')
      }
      await file.save(saved)
    }
  })
  nextEventId(101)
  done(a, A, 2101)
  failReads = true
  await expect(source.itemsChanged(ITEMS_NOTICE)).resolves.toBeUndefined()
  failReads = false
  failSaves = true
  await expect(source.itemsChanged(ITEMS_NOTICE)).resolves.toBeUndefined()
  expect(played()).toEqual([])
  expect(marks().itemEventCursor).toBe(2)
  expect(logs).toHaveLength(1)

  failSaves = false
  done(b, A, 2102)
  await source.itemsChanged(ITEMS_NOTICE)
  expect(played()).toEqual([
    ['item:1:done:101', 2101, 'm1'],
    ['item:2:done:102', 2102, 'm1']
  ])
})
