import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import Database from '../../../../sqlite/sync-database'
import {
  LEGACY_ITEMS_MAIL_SENDER,
  LEGACY_MAIL_TAKER,
  LEGACY_ORCHESTRATION_SESSION_INDEXES,
  LEGACY_SESSION_ADDRESS,
  LEGACY_SESSION_ID_COLUMNS
} from '../../../../../shared/legacy/orca-persisted-names'
import { OrchestrationDb } from '../orchestration-db'
import {
  applyOrchestrationLoftNames,
  hasOrchestrationLegacyNames,
  SESSION_ID_COLUMNS,
  SESSION_INDEXES
} from './migrate-v59-loft-names'

const NEW_ADDRESS = 'agent_loft_session_id:'
const NEW_ITEMS_SENDER = 'agent-loft:items'

const directories: string[] = []
afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

/** A v58 file as 1.7.x left it: old column and index names, old and new addresses mixed. */
function seedLegacyDatabase(): string {
  const directory = mkdtempSync(join(tmpdir(), 'loft-v59-'))
  directories.push(directory)
  const path = join(directory, 'orchestration.db')
  new OrchestrationDb(path).close()
  const raw = new Database(path)
  for (const { name: table } of raw
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all() as { name: string }[]) {
    const names = (raw.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map(
      (row) => row.name
    )
    SESSION_ID_COLUMNS.forEach((current, index) => {
      if (names.includes(current)) {
        raw.exec(
          `ALTER TABLE "${table}" RENAME COLUMN ${current} TO ${LEGACY_SESSION_ID_COLUMNS[index]}`
        )
      }
    })
  }
  SESSION_INDEXES.forEach((current, index) => {
    const row = raw
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?")
      .get(current) as { sql: string } | undefined
    if (row) {
      raw.exec(`DROP INDEX ${current}`)
      raw.exec(row.sql.replace(current, LEGACY_ORCHESTRATION_SESSION_INDEXES[index]!))
    }
  })
  const message = raw.prepare(
    'INSERT INTO messages (id, from_handle, to_handle, subject) VALUES (?, ?, ?, ?)'
  )
  message.run('m-old', `${LEGACY_SESSION_ADDRESS}aaa`, `${LEGACY_SESSION_ADDRESS}bbb`, 'old')
  message.run('m-new', `${NEW_ADDRESS}aaa`, `${NEW_ADDRESS}ccc`, 'new')
  message.run('m-items-old', LEGACY_ITEMS_MAIL_SENDER, `${NEW_ADDRESS}aaa`, 'item')
  message.run('m-items-new', NEW_ITEMS_SENDER, `${LEGACY_SESSION_ADDRESS}aaa`, 'item')
  message.run('m-terminal', 'term_1', 'term_2', 'plain')
  const handle = raw.prepare(
    'INSERT INTO run_coordinator_handles (run_id, terminal_handle) VALUES (?, ?)'
  )
  // The same handle under both spellings: the key keeps one row.
  handle.run('run-1', `${LEGACY_SESSION_ADDRESS}aaa`)
  handle.run('run-1', `${NEW_ADDRESS}aaa`)
  handle.run('run-1', `${LEGACY_SESSION_ADDRESS}ddd`)
  raw
    .prepare(
      `INSERT INTO question_threads (message_id, run_id, dispatch_id, asker_handle, taken_by)
       VALUES ('m-old', 'run-1', 'd-1', ?, ?)`
    )
    .run(`${LEGACY_SESSION_ADDRESS}aaa`, LEGACY_MAIL_TAKER)
  raw.pragma('user_version = 58')
  raw.close()
  return path
}

function dump(path: string): string {
  const raw = new Database(path, { readonly: true })
  try {
    const schema = raw
      .prepare(
        "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name"
      )
      .all()
    const rows = ['messages', 'run_coordinator_handles', 'question_threads'].map((table) =>
      raw.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()
    )
    return JSON.stringify({ schema, rows, version: raw.pragma('user_version', { simple: true }) })
  } finally {
    raw.close()
  }
}

function handles(path: string): { messages: unknown[]; coordinator: unknown[]; taken: unknown } {
  const raw = new Database(path, { readonly: true })
  try {
    return {
      messages: raw.prepare('SELECT id, from_handle, to_handle FROM messages ORDER BY id').all(),
      coordinator: raw
        .prepare('SELECT terminal_handle FROM run_coordinator_handles ORDER BY terminal_handle')
        .all(),
      taken: raw.prepare('SELECT asker_handle, taken_by FROM question_threads').get()
    }
  } finally {
    raw.close()
  }
}

describe('v59: orchestration names from 1.7.x', () => {
  it('renames columns, indexes, addresses and senders, keeping every row', () => {
    const path = seedLegacyDatabase()
    const db = new OrchestrationDb(path)
    try {
      expect(db.db.pragma('user_version', { simple: true })).toBe(59)
      expect(hasOrchestrationLegacyNames(db.db)).toBe(false)
      const indexes = (
        db.db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as {
          name: string
        }[]
      ).map((row) => row.name)
      for (const index of SESSION_INDEXES) {
        expect(indexes).toContain(index)
      }
      // A range scan over the new prefix finds the old rows too.
      const scanned = db.db
        .prepare('SELECT id FROM messages WHERE from_handle >= ? AND from_handle < ? ORDER BY id')
        .all(NEW_ADDRESS, `${NEW_ADDRESS.slice(0, -1)};`)
      expect(scanned).toEqual([{ id: 'm-new' }, { id: 'm-old' }])
    } finally {
      db.close()
    }
    expect(handles(path)).toEqual({
      messages: [
        { id: 'm-items-new', from_handle: NEW_ITEMS_SENDER, to_handle: `${NEW_ADDRESS}aaa` },
        { id: 'm-items-old', from_handle: NEW_ITEMS_SENDER, to_handle: `${NEW_ADDRESS}aaa` },
        { id: 'm-new', from_handle: `${NEW_ADDRESS}aaa`, to_handle: `${NEW_ADDRESS}ccc` },
        { id: 'm-old', from_handle: `${NEW_ADDRESS}aaa`, to_handle: `${NEW_ADDRESS}bbb` },
        { id: 'm-terminal', from_handle: 'term_1', to_handle: 'term_2' }
      ],
      coordinator: [
        { terminal_handle: `${NEW_ADDRESS}aaa` },
        { terminal_handle: `${NEW_ADDRESS}ddd` }
      ],
      taken: { asker_handle: `${NEW_ADDRESS}aaa`, taken_by: 'loft' }
    })
  })

  it('finishes after a crash mid-way and changes nothing on a second run', () => {
    const path = seedLegacyDatabase()
    const before = dump(path)
    const crashed = new Database(path)
    crashed.exec('BEGIN IMMEDIATE')
    applyOrchestrationLoftNames(crashed)
    // Closing with the transaction open is what a crash leaves: SQLite rolls it back.
    crashed.close()
    expect(dump(path)).toBe(before)

    new OrchestrationDb(path).close()
    const migrated = dump(path)
    const again = new Database(path)
    again.exec('BEGIN IMMEDIATE')
    applyOrchestrationLoftNames(again)
    again.exec('COMMIT')
    again.close()
    new OrchestrationDb(path).close()
    expect(dump(path)).toBe(migrated)
  })
})
