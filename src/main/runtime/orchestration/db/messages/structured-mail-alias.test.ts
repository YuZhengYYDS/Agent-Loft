import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { OrchestrationDb } from '../orchestration-db'
import { StructuredMailPasses } from '../../mailbox/structured-pointer/structured-mail-passes'
import { StructuredMailStartRetry } from '../../mailbox/structured-mail/structured-mail-start-retry'
import {
  offerMailToAnyAgent,
  offerRestoredMailOnlyToRunningAgent,
  restoredMailNeedsRunningAgent
} from '../../mailbox/structured-pointer/restored-mail-admission'

const session = 'fixture_0001'
const old = `orca_session_id:${session}`
const current = `agent_loft_session_id:${session}`
const attempt = (mailbox: string, operation = 'one') => ({
  mailbox_handle: mailbox,
  message_id: 'm',
  session_id: session,
  operation_id: operation,
  minted_at_ms: 1
})
let active: OrchestrationDb | undefined
function open(path = ':memory:'): OrchestrationDb {
  active?.close()
  active = new OrchestrationDb(path)
  return active
}
let dir: string | undefined
afterEach(() => {
  active?.close()
  active = undefined
  if (dir) {
    rmSync(dir, { recursive: true, force: true })
    dir = undefined
  }
})

function seed(db: OrchestrationDb, to: string): void {
  db.db
    .prepare(
      `INSERT INTO messages (id, run_id, from_handle, to_handle, subject, type)
       VALUES ('m', 'fixture-run', 'sender', ?, 'fixture', 'escalation')`
    )
    .run(to)
}

it.each([
  [old, current],
  [current, old],
  [old, old],
  [current, current]
])('holds an escalation for %s through %s without early delivery', (to, handle) => {
  const db = open()
  seed(db, to)
  const other = handle === current ? old : current
  const stored = () => db.db.prepare('SELECT to_handle, read, delivered_at FROM messages').get()
  const pending = () => db.getUndeliveredUnreadMessages(handle, ['escalation'], { limit: 1 })
  expect(pending()).toHaveLength(1)
  db.db.exec('BEGIN')
  expect(db.reserveStructuredMailSend(attempt(handle), undefined, false, false)).toBe(true)
  expect(db.hasStructuredMailSend(other)).toBe(true)
  expect(db.getStructuredMailSends(other)).toEqual([attempt(handle)])
  expect(pending()).toHaveLength(0)
  expect(db.getUndeliveredUnreadSequence(other, {})).toBeUndefined()
  expect(stored()).toMatchObject({ to_handle: to, read: 0, delivered_at: null })
  for (const op of ['one', 'two']) {
    expect(db.reserveStructuredMailSend(attempt(other, op))).toBe(false)
  }
  expect(db.retireStructuredMailSend(attempt(other), { read: false, taker: null })).toBe(true)
  expect(pending()).toHaveLength(0)
  expect(stored()).toEqual({ to_handle: to, read: 0, delivered_at: expect.any(String) })
  db.db.exec('ROLLBACK')
  expect(pending()).toHaveLength(1)
})

it('recovers a saved attempt and fences stale callbacks after replacement', () => {
  dir = mkdtempSync(join(tmpdir(), 'mail-alias-'))
  const path = join(dir, 'fixture.db')
  let db = open(path)
  seed(db, current)
  expect(db.reserveStructuredMailSend(attempt(old), undefined, true, false)).toBe(true)
  db = open(path)
  expect(db.getStructuredMailSend(current, 'm')).toEqual(attempt(old))
  const next = attempt(current, 'two')
  expect(db.reserveStructuredMailSend(attempt(current), 'one', true, false)).toBe(true)
  expect(db.reserveStructuredMailSend(next, 'wrong')).toBe(false)
  expect(db.reserveStructuredMailSend(next, 'one', true, false)).toBe(true)
  expect(db.reserveStructuredMailSend(next, 'one')).toBe(false)
  expect(db.releaseStructuredMailSend(attempt(old))).toBe(false)
  expect(db.getStructuredMailSend(current, 'm')).toEqual(attempt(old, 'two'))
  db.markAsDelivered(['m'], old)
  expect(db.getMessageById('m')?.delivered_at).toBeTruthy()
  expect(db.releaseStructuredMailSend(next)).toBe(true)
  expect(db.getUndeliveredUnreadMessages(old)).toHaveLength(1)
  expect(db.getMessageById('m')?.whole_offer_operation_id).toBeNull()
})

it('keeps distinct historical attempts separate until each settles', () => {
  const db = open()
  seed(db, old)
  for (const row of [attempt(current), attempt(old, 'two')]) {
    db.db
      .prepare('INSERT INTO structured_mail_sends VALUES (?, ?, ?, ?, ?)')
      .run(...Object.values(row))
    expect(db.getStructuredMailSend(row.mailbox_handle, 'm')).toEqual(row)
  }
  expect(db.reserveStructuredMailSend(attempt(current, 'three'), 'one')).toBe(false)
  expect(db.releaseStructuredMailSend(attempt(current))).toBe(true)
  expect(db.getStructuredMailSends(current)).toEqual([attempt(old, 'two')])
  expect(db.getUndeliveredUnreadMessages(old)).toHaveLength(0)
  expect(db.retireStructuredMailSend(attempt(old, 'two'), { read: false, taker: null })).toBe(true)
  expect(db.getUndeliveredUnreadMessages(current)).toHaveLength(0)
})

it('moves only matching message and operation pairs and keeps the stored address', () => {
  const db = open()
  const rows = Array.from({ length: 6 }, (_, i) => ({
    ...attempt(old, 'op' + i),
    message_id: 'm' + i
  }))
  for (const row of rows) {
    expect(db.reserveStructuredMailSend(row, undefined, false, false)).toBe(true)
  }
  const callbacks = rows.map((row) => ({ ...row, mailbox_handle: current }))
  callbacks[0]!.operation_id = 'op1'
  db.moveStructuredMailSends(callbacks, 'card')
  expect(db.getStructuredMailSend(current, 'm0')).toEqual(rows[0])
  expect(db.getStructuredMailSend(current, 'm1')).toEqual({ ...rows[1], operation_id: 'card' })
})

it('never aliases another session, role, wrapped address or invalid id', () => {
  const db = open()
  const pairs: string[][] = [
    [old, 'agent_loft_session_id:fixture_0002'],
    [old, 'run:' + session],
    [old, 'dispatch:' + session],
    [old, 'chat:' + current],
    [old, session],
    ...['short', 'term_12345', 'structworker_12345', 'a'.repeat(129), session + '.', session + '\0x']
      .map((id) => ['orca_session_id:' + id, 'agent_loft_session_id:' + id])
  ]
  for (const [a, b] of pairs) {
    seed(db, b)
    expect(db.reserveStructuredMailSend(attempt(a), undefined, false, false)).toBe(true)
    expect(db.hasStructuredMailSend(b)).toBe(false)
    expect(db.getUndeliveredUnreadMessages(b)).toHaveLength(1)
    expect(db.releaseStructuredMailSend(attempt(b))).toBe(false)
    db.db.exec('DELETE FROM structured_mail_sends; DELETE FROM messages')
  }
})

it('shares in-flight passes, restart holds and final rejection holds between spellings', async () => {
  const passes = new StructuredMailPasses()
  await passes.run(
    old,
    undefined,
    async () => {
      expect(passes.has(current)).toBe(true)
      expect(passes.has('run:' + session)).toBe(false)
    },
    () => {}
  )
  offerRestoredMailOnlyToRunningAgent(old)
  try {
    expect(restoredMailNeedsRunningAgent(current)).toBe(true)
  } finally {
    offerMailToAnyAgent(current)
  }
  expect(restoredMailNeedsRunningAgent(old)).toBe(false)
  const retry = new StructuredMailStartRetry(() => {})
  retry.forMailbox(old, session)?.final([attempt(old)])
  expect(retry.held(current, session)).toBe(true)
  retry.forget(current)
  expect(retry.held(old, session)).toBe(false)
})
