import type Database from '../../../../sqlite/sync-database'
import {
  LEGACY_MAIL_TAKER,
  LEGACY_ORCHESTRATION_SESSION_INDEXES,
  LEGACY_SESSION_ADDRESS,
  LEGACY_SESSION_ID_COLUMNS
} from '../../../../../shared/legacy/orca-persisted-names'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../../../shared/agent-session/identity/orca-session-address-prefix'
import {
  LOFT_MAIL_SENDER_RENAMES,
  LOFT_MAIL_TAKER
} from '../../../../../shared/orchestration/loft-mail-senders'

/** 1.8.0 column names, in the order of LEGACY_SESSION_ID_COLUMNS. */
export const SESSION_ID_COLUMNS = [
  'coordinator_loft_session_id',
  'coordinator_loft_session_id_generation',
  'creator_loft_session_id',
  'assignee_loft_session_id'
] as const

/** 1.8.0 index names, in the order of LEGACY_ORCHESTRATION_SESSION_INDEXES. */
export const SESSION_INDEXES = [
  'idx_runs_coordinator_loft_session_id',
  'idx_dispatch_assignee_loft_session_id',
  'idx_dispatch_creator_loft_session_id',
  'idx_dispatch_assignee_loft_session_backfill',
  'idx_dispatch_creator_loft_session_backfill',
  'idx_dispatch_active_creator_loft_session'
] as const

/** Its partial predicate named the old address prefix; schema-column-probes recreates it. */
const LEGACY_PREFIX_PARTIAL_INDEXES = ['idx_messages_chat_request_pair'] as const

const quote = (name: string): string => `"${name.replaceAll('"', '""')}"`

function tables(db: Database.Database): string[] {
  return (
    db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
  ).map((row) => row.name)
}

function columns(db: Database.Database, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${quote(table)})`).all() as { name: string }[]).map(
    (row) => row.name
  )
}

/**
 * Moves an orchestration database written by Agent Loft <=1.7.x to the 1.8.0 names: session-id
 * columns and their indexes, stored `orca_session_id:` addresses, and Agent Loft's own mail senders
 * and question taker. Idempotent; the caller holds the write transaction.
 */
export function applyOrchestrationLoftNames(db: Database.Database): void {
  const allTables = tables(db)
  const tableColumns = new Map(allTables.map((table) => [table, columns(db, table)]))
  // Rename the columns first: RENAME COLUMN rewrites the indexes, triggers and views that name them.
  for (const [table, names] of tableColumns) {
    LEGACY_SESSION_ID_COLUMNS.forEach((legacy, index) => {
      const current = SESSION_ID_COLUMNS[index]
      if (!names.includes(legacy)) {
        return
      }
      if (names.includes(current)) {
        // Only a build that wrote both could leave this; keep the new column and the old values unread.
        throw new Error(`orchestration table ${table} has both ${legacy} and ${current}`)
      }
      db.exec(`ALTER TABLE ${quote(table)} RENAME COLUMN ${quote(legacy)} TO ${quote(current)}`)
    })
  }
  LEGACY_ORCHESTRATION_SESSION_INDEXES.forEach((legacy, index) => {
    const row = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?")
      .get(legacy) as { sql: string | null } | undefined
    if (!row) {
      return
    }
    const current = SESSION_INDEXES[index]
    db.exec(`DROP INDEX ${quote(legacy)}`)
    if (row.sql) {
      db.exec(`DROP INDEX IF EXISTS ${quote(current)}`)
      db.exec(row.sql.replace(legacy, current))
    }
  })
  for (const index of LEGACY_PREFIX_PARTIAL_INDEXES) {
    db.exec(`DROP INDEX IF EXISTS ${quote(index)}`)
  }
  rewriteAddresses(db, tableColumns)
}

function rewriteAddresses(db: Database.Database, tableColumns: Map<string, string[]>): void {
  const legacyLength = LEGACY_SESSION_ADDRESS.length
  for (const [table, names] of tableColumns) {
    const t = quote(table)
    const { keyed, unique } = uniqueColumns(db, table)
    for (const column of names.filter((name) => name.includes('handle'))) {
      const c = quote(column)
      // A row whose new spelling already exists is kept as it is; where the handle is part of the
      // key, that old row is redundant and goes (as v43 did). Readers still accept the old spelling.
      const or = unique.has(column) ? 'OR IGNORE ' : ''
      db.prepare(
        `UPDATE ${or}${t} SET ${c} = ? || substr(${c}, ${legacyLength + 1})
         WHERE substr(${c}, 1, ${legacyLength}) = ?`
      ).run(ORCA_SESSION_ADDRESS_PREFIX, LEGACY_SESSION_ADDRESS)
      for (const [legacy, current] of LOFT_MAIL_SENDER_RENAMES) {
        db.prepare(`UPDATE ${or}${t} SET ${c} = ? WHERE ${c} = ?`).run(current, legacy)
      }
      if (keyed.has(column)) {
        db.prepare(`DELETE FROM ${t} WHERE substr(${c}, 1, ${legacyLength}) = ?`).run(
          LEGACY_SESSION_ADDRESS
        )
        for (const [legacy] of LOFT_MAIL_SENDER_RENAMES) {
          db.prepare(`DELETE FROM ${t} WHERE ${c} = ?`).run(legacy)
        }
      }
    }
    if (names.includes('taken_by')) {
      db.prepare(`UPDATE ${t} SET taken_by = ? WHERE taken_by = ?`).run(
        LOFT_MAIL_TAKER,
        LEGACY_MAIL_TAKER
      )
    }
  }
}

/** Columns of the primary key (`keyed`), and of any unique index or key, partial ones included. */
function uniqueColumns(
  db: Database.Database,
  table: string
): { keyed: Set<string>; unique: Set<string> } {
  const keyed = new Set(
    (db.prepare(`PRAGMA table_info(${quote(table)})`).all() as { name: string; pk: number }[])
      .filter((row) => row.pk > 0)
      .map((row) => row.name)
  )
  const unique = new Set(keyed)
  const indexes = db.prepare(`PRAGMA index_list(${quote(table)})`).all() as {
    name: string
    unique: number
  }[]
  for (const index of indexes.filter((entry) => entry.unique === 1)) {
    for (const row of db.prepare(`PRAGMA index_info(${quote(index.name)})`).all() as {
      name: string | null
    }[]) {
      if (row.name !== null) {
        unique.add(row.name)
      }
    }
  }
  return { keyed, unique }
}

/** Whether a database still has anything applyOrchestrationLoftNames would change. */
export function hasOrchestrationLegacyNames(db: Database.Database): boolean {
  for (const table of tables(db)) {
    const names = columns(db, table)
    if (LEGACY_SESSION_ID_COLUMNS.some((legacy) => names.includes(legacy))) {
      return true
    }
  }
  return LEGACY_ORCHESTRATION_SESSION_INDEXES.some(
    (index) =>
      db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?").get(index) !==
      undefined
  )
}

/** The 1.8.0 version: the last one whose database can still hold 1.7.x names. */
export const LOFT_NAMES_SCHEMA_VERSION = 59

/**
 * Applies the 1.8.0 names to a database a 1.7.x build last wrote, in one write transaction, and
 * stamps v59 when it was at v58. The startup runner normally did this already; a database it never
 * saw (another host's, a copy) is migrated here. Older stamps finish the rest in migrate().
 */
export function applyOrchestrationLoftNamesOnOpen(db: Database.Database): boolean {
  const stored = Number(db.pragma('user_version', { simple: true }))
  if (stored <= 0 || stored >= LOFT_NAMES_SCHEMA_VERSION) {
    return false
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    applyOrchestrationLoftNames(db)
    if (Number(db.pragma('user_version', { simple: true })) === LOFT_NAMES_SCHEMA_VERSION - 1) {
      db.pragma(`user_version = ${LOFT_NAMES_SCHEMA_VERSION}`)
    }
    db.exec('COMMIT')
  } catch (error) {
    if (db.isTransaction) {
      db.exec('ROLLBACK')
    }
    throw error
  }
  return true
}
