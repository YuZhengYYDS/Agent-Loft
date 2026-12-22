// The hook's promises to the write it observes: it cannot fail it, it reads and plays only what
// is committed, and it costs no read while the office is closed or no window listens.
import { afterEach, expect, it, vi } from 'vitest'
import { setTowerCollabObserver } from './collab-orchestration-hook'
import {
  address,
  collabRig,
  SESSION_A,
  SESSION_B,
  type CollabRig
} from './collab-source.test-fixture'

let rig: CollabRig | null = null
afterEach(() => {
  rig?.close()
  rig = null
})

const mail = (type: 'handoff' | 'question' | 'status', subject = 'Take over') => ({
  from: address(SESSION_A),
  to: address(SESSION_B),
  subject,
  type
})

it('returns and commits every observed write when the listener throws', async () => {
  rig = await collabRig()
  const { db, startDispatch } = rig
  let thrown = 0
  setTowerCollabObserver({
    wanted: () => true,
    observe: () => {
      thrown++
      throw new Error('listener failed')
    }
  })
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  const statusOf = (dispatchId: string) => db.getDispatchContextById(dispatchId)?.status
  try {
    const stored = db.insertMessage(mail('handoff'))
    expect(db.getMessageById(stored.id)?.subject).toBe('Take over')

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
      fromBotId: 'a',
      toBotId: 'b',
      purpose: 'handoff',
      depth: 1,
      record: '{}',
      message: { ...mail('handoff', 'Yours'), id: 'msg_admitted' }
    })
    expect(admitted.kind).toBe('sent')
    expect(db.getBotRequest('msg_admitted')?.to_bot_id).toBe('b')
    expect(db.getMessageById('msg_admitted')?.subject).toBe('Yours')

    db.reserveBotRequest({
      messageId: 'msg_reserved',
      rootKey: 'root-2',
      fromBotId: 'a',
      toBotId: 'b',
      purpose: 'question',
      depth: 1,
      record: '{}'
    })
    const reserved = db.admitReservedBotRequest({
      ...mail('question', 'Which?'),
      id: 'msg_reserved'
    })
    expect(reserved.id).toBe('msg_reserved')
    expect(db.getMessageById('msg_reserved')?.type).toBe('question')
    // insert, 2 starts, settle (outer and in-transaction), complete, 2 admits and their 2 inserts.
    expect(thrown).toBe(10)

    // A listener that fails before it is even asked changes nothing either.
    setTowerCollabObserver({
      wanted: () => {
        throw new Error('no answer')
      },
      observe: () => undefined
    })
    expect(db.getMessageById(db.insertMessage(mail('handoff', 'Again')).id)?.subject).toBe('Again')
  } finally {
    error.mockRestore()
  }
})

it('keeps going when resolving, pushing to the tower or saving the marks throws', async () => {
  let failing = true
  rig = await collabRig({
    deps: {
      bots: {
        bots: () => [
          { id: 'a', name: 'Fable' },
          { id: 'b', name: 'Helper' }
        ],
        groupMemberBot: () => null,
        homeChatBot: (sessionId) => {
          if (failing) {
            throw new Error('lookup failed')
          }
          return sessionId === SESSION_A ? 'a' : 'b'
        }
      },
      marks: {
        load: async () => ({ itemEventCursor: 0, playedIds: [] }),
        save: async () => {
          throw new Error('disk full')
        }
      }
    }
  })
  const { db, flush, events, source, tower, logs } = rig
  const lost = db.insertMessage(mail('handoff'))
  expect(flush).not.toThrow()
  failing = false
  vi.mocked(tower.publishCollabEvent).mockImplementationOnce(() => {
    throw new Error('window gone')
  })
  const unsent = db.insertMessage(mail('handoff'))
  expect(flush).not.toThrow()
  const played = db.insertMessage(mail('handoff'))
  flush()
  await source.settled()
  expect(db.getMessageById(lost.id)?.id).toBe(lost.id)
  expect(db.getMessageById(unsent.id)?.id).toBe(unsent.id)
  expect(events.map((event) => event.id)).toEqual([played.id])
  expect(logs).toHaveLength(1)
})

it('plays and marks nothing of a write rolled back in the same tick', async () => {
  rig = await collabRig()
  const { db, flush, events, saves, source } = rig
  db.db.exec('SAVEPOINT outer_write')
  const asked = db.insertMessage(mail('question'))
  db.db.exec('ROLLBACK TO outer_write')
  db.db.exec('RELEASE outer_write')
  flush()
  await source.settled()
  expect(db.getMessageById(asked.id)).toBeUndefined()
  expect([events, saves]).toEqual([[], []])
})

it('waits while the outer transaction is open: rolled back later, nothing plays or is marked', async () => {
  rig = await collabRig()
  const { db, flush, events, saves, source, deferred } = rig
  db.db.exec('SAVEPOINT outer_write')
  const asked = db.insertMessage(mail('question'))
  flush()
  // Still open after the deferred read was due: not read, not played, looked at again later.
  expect([events, saves, deferred.length]).toEqual([[], [], 1])
  db.db.exec('ROLLBACK TO outer_write')
  db.db.exec('RELEASE outer_write')
  flush()
  await source.settled()
  expect(db.getMessageById(asked.id)).toBeUndefined()
  expect([events, saves, deferred.length]).toEqual([[], [], 0])
})

it('waits while the outer transaction is open: committed later, one event and one mark', async () => {
  rig = await collabRig()
  const { db, flush, events, saves, source } = rig
  db.db.exec('SAVEPOINT outer_write')
  db.db.exec('SAVEPOINT inner_write')
  const asked = db.insertMessage(mail('question', 'Which one?'))
  db.db.exec('RELEASE inner_write')
  flush()
  expect(events).toEqual([])
  db.db.exec('RELEASE outer_write')
  flush()
  flush()
  await source.settled()
  expect(
    events.map(({ id, kind, fromMemberId, toMemberId, title }) => [
      id,
      kind,
      fromMemberId,
      toMemberId,
      title
    ])
  ).toEqual([[asked.id, 'help-request', 'm1', 'm2', 'Which one?']])
  expect(saves).toEqual([{ itemEventCursor: 0, playedIds: [asked.id] }])
})

it('drops a write whose transaction stays open past the retries, and logs it once', async () => {
  rig = await collabRig()
  const { db, flush, events, saves, logs, deferred } = rig
  db.db.exec('SAVEPOINT outer_write')
  db.insertMessage(mail('question'))
  db.insertMessage(mail('handoff'))
  let turns = 0
  while (deferred.length > 0) {
    flush()
    turns++
  }
  db.db.exec('RELEASE outer_write')
  flush()
  // The first read and 5 more looks.
  expect(turns).toBe(6)
  expect([events, saves]).toEqual([[], []])
  expect(logs).toHaveLength(1)
})

it('plays what a database transaction committed and nothing of one it rolled back', async () => {
  rig = await collabRig()
  const { db, flush, events, startDispatch } = rig
  const write = (end: 'COMMIT' | 'ROLLBACK') => {
    const started = startDispatch()
    db.markWorkerDispatchReady(started.dispatchId)
    flush()
    events.length = 0
    db.db.exec('BEGIN')
    const stored = db.insertMessage(mail('handoff'))
    const settled = db.settleWorkerReportInTransaction({
      ...started,
      outcome: 'succeeded',
      result: 'Done'
    })
    expect(settled).toMatchObject({ action: 'settled', duplicate: false })
    db.db.exec(end)
    flush()
    return { mailId: stored.id, dispatchId: started.dispatchId }
  }
  const rolledBack = write('ROLLBACK')
  expect(db.getMessageById(rolledBack.mailId)).toBeUndefined()
  expect(db.getDispatchContextById(rolledBack.dispatchId)?.status).toBe('dispatched')
  expect(events).toEqual([])

  const committed = write('COMMIT')
  expect(events.map((event) => event.id)).toEqual([
    committed.mailId,
    `result:${committed.dispatchId}`
  ])
})

/** 1000 plain status writes and one handoff, counted as astra6.3's hook-counts.txt counts them. */
async function countReads(mode: 'closed' | 'no-window' | 'listening') {
  const counted = await collabRig({ listening: () => mode === 'listening' })
  try {
    if (mode === 'closed') {
      setTowerCollabObserver(null)
    }
    const { db, deferred, flush, counts, events } = counted
    const rows = vi.spyOn(db, 'getMessageById')
    const requests = vi.spyOn(db, 'getBotRequest')
    const prepared = vi.spyOn(db.db, 'prepare')
    for (let index = 0; index < 1000; index++) {
      db.insertMessage(mail('status'))
    }
    const afterStatus = { queued: deferred.length, rows: rows.mock.calls.length }
    const before = prepared.mock.calls.length
    db.insertMessage(mail('handoff'))
    const handoffWrite = prepared.mock.calls.length - before
    const queued = deferred.length
    flush()
    return {
      afterStatus,
      handoffWrite,
      queued,
      rows: rows.mock.calls.length,
      requests: requests.mock.calls.length,
      queriesAfter: prepared.mock.calls.length - before - handoffWrite,
      resolutions: counts.resolutions,
      events: events.length
    }
  } finally {
    counted.close()
  }
}

it('reads nothing for plain status writes, and nothing at all while closed or unwatched', async () => {
  const nothing = {
    afterStatus: { queued: 0, rows: 0 },
    handoffWrite: 6,
    queued: 0,
    rows: 0,
    requests: 0,
    queriesAfter: 0,
    resolutions: 0,
    events: 0
  }
  expect(await countReads('closed')).toEqual(nothing)
  expect(await countReads('no-window')).toEqual(nothing)
  // A window listens: the 1000 status writes still cost nothing; the one handoff is read after
  // its write, which itself runs the same 6 statements.
  expect(await countReads('listening')).toEqual({
    afterStatus: { queued: 0, rows: 0 },
    handoffWrite: 6,
    queued: 1,
    rows: 1,
    requests: 1,
    queriesAfter: 4,
    resolutions: 2,
    events: 1
  })
})
