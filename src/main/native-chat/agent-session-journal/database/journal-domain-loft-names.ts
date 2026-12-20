import type Database from '../../../sqlite/sync-database'
import type { SqliteBindings } from '../../../sqlite/sqlite-statement'
import {
  LEGACY_AGENT_SESSION_FRAME_PROVIDER,
  LEGACY_JOURNAL_ITEM_PROVIDER
} from '../../../../shared/legacy/orca-persisted-names'
import {
  AGENT_SESSION_FRAME_PROVIDER,
  currentJournalItemNames,
  JOURNAL_ITEM_FRAME_PATHS,
  JOURNAL_ITEM_ID_PATHS,
  JOURNAL_ITEM_PROVIDER
} from '../../../../shared/agent-session/journal/agent-session-journal-names'
import {
  compressJournalWireJson,
  decompressJournalWireBlob,
  JOURNAL_COMPRESSED_WIRE_VERSION
} from '../journal-domain-wire-blob'

// 1.8.0 names in a 1.7.x chat journal: 1.7.x item ids take the `loft:` prefix, and Agent Loft's own frames
// name `loft` as their provider. Only ids and frame providers at known places change; message text,
// tool input and every other string keep their bytes.

const OLD = `${LEGACY_JOURNAL_ITEM_PROVIDER}:`
const NEW = `${JOURNAL_ITEM_PROVIDER}:`

/** Columns that hold one item id each. */
const ID_COLUMNS: readonly (readonly [string, readonly string[]])[] = [
  [
    'journal_items',
    ['item_id', 'turn_item_id', 'queue_failure_report_turn_item_id', 'opener_item_id']
  ],
  ['journal_chat_state', ['derived_turn_item_id']],
  ['journal_connector_replies', ['turn_item_id']],
  ['journal_delivered_prompts', ['item_id']],
  ['journal_input_end_observations', ['source_item_key']],
  ['journal_item_aliases', ['provider_item_id', 'item_id']],
  ['journal_item_subagent_names', ['item_id']],
  ['journal_item_tombstones', ['item_id']],
  ['journal_queue_cards', ['command_turn_item_id']],
  ['journal_rewind_checkpoints', ['item_id']],
  ['journal_submission_attempts', ['item_id', 'steer_turn_item_id']],
  ['journal_text_tail', ['item_id', 'turn_item_id']],
  ['pr_chat_actions', ['anchor_item_id']],
  ['pr_pending_actions', ['anchor_item_id']],
  ['pr_event_deliveries', ['item_id']]
]

type JsonColumn = { table: string; column: string; ids: string[]; frames: string[] }

const at = (root: string, paths: readonly string[]) => paths.map((path) => `${root}.${path}`)
const itemPaths = (root: string) => ({
  ids: at(root, JOURNAL_ITEM_ID_PATHS),
  frames: at(root, JOURNAL_ITEM_FRAME_PATHS)
})
const SUBMISSION_IDS = ['$.providerItemId', '$.answeredInTurn.turnItemId']

/** JSON columns and the paths in them that hold item ids (`[]` is any array index). */
const JSON_COLUMNS: readonly JsonColumn[] = [
  { table: 'journal_items', column: 'payload_json', ...itemPaths('$') },
  { table: 'journal_items', column: 'wire_json', ...itemPaths('$') },
  {
    table: 'journal_items',
    column: 'placement_json',
    ids: at('$', JOURNAL_ITEM_ID_PATHS),
    frames: []
  },
  {
    table: 'journal_items',
    column: 'outline_source_json',
    ids: [...itemPaths('$.item').ids, '$.message.id'],
    frames: itemPaths('$.item').frames
  },
  { table: 'journal_submission_attempts', column: 'payload_json', ids: SUBMISSION_IDS, frames: [] },
  { table: 'journal_submission_attempts', column: 'outline_json', ids: SUBMISSION_IDS, frames: [] },
  {
    table: 'journal_submission_attempts',
    column: 'facts_json',
    ids: at('$.admission.sourcePlacement', JOURNAL_ITEM_ID_PATHS),
    frames: []
  },
  { table: 'journal_send_receipts', column: 'payload_json', ids: SUBMISSION_IDS, frames: [] },
  {
    table: 'journal_events',
    column: 'changes_json',
    ids: [...itemPaths('$.items[]').ids, '$.removedItemIds[]'],
    frames: []
  },
  {
    table: 'journal_outline_cache',
    column: 'outline_json',
    ids: ['$.entries[].itemId', '$.entries[].turnKey'],
    frames: []
  }
]

export type JournalDomainLoftNamesCounts = { rows: number; tables: Set<string> }

/** Test seam: runs after each table's rewrite, inside the transaction. */
export type JournalDomainLoftNamesHooks = { afterTable?: (table: string) => void }

/** Null: the whole journal. A session: only that chat's rows (a chat converted after the upgrade). */
type Scope = { sessionId: string | null }

function columnsOf(db: Database.Database, table: string): Set<string> {
  return new Set(
    db
      .prepare(`SELECT name FROM pragma_table_xinfo(?) WHERE hidden=0`)
      .all(table)
      .map((row) => String(row.name))
  )
}

function rowKeyOf(db: Database.Database, table: string): string[] {
  const rowid = db
    .prepare(`SELECT 1 FROM sqlite_schema WHERE name=? AND sql LIKE '%WITHOUT ROWID%'`)
    .get(table)
  if (!rowid) {
    return ['rowid']
  }
  return db
    .prepare(`SELECT name FROM pragma_table_info(?) WHERE pk>0 ORDER BY pk`)
    .all(table)
    .map((row) => String(row.name))
}

function renameIdColumns(
  db: Database.Database,
  table: string,
  columns: readonly string[],
  { sessionId }: Scope,
  counts: JournalDomainLoftNamesCounts
): void {
  for (const column of columns) {
    const { changes } = db
      .prepare(
        `UPDATE ${table} SET ${column}=?1 || substr(${column},?3) WHERE ${column}>=?2 AND ${column}<?4
        ${sessionId === null ? '' : 'AND session_id=?5'}`
      )
      .run(
        NEW,
        OLD,
        OLD.length + 1,
        `${OLD.slice(0, -1)};`,
        ...(sessionId === null ? [] : [sessionId])
      )
    counts.rows += Number(changes)
    if (Number(changes) > 0) {
      counts.tables.add(table)
    }
  }
}

const pattern = (path: string) => path.replace(/\[\d+\]/g, '[]')

function renameJsonColumn(
  db: Database.Database,
  { table, column, ids, frames }: JsonColumn,
  { sessionId }: Scope,
  counts: JournalDomainLoftNamesCounts
): void {
  const key = rowKeyOf(db, table)
  const keyList = key.map((name, index) => `t.${name} AS k${index}`).join(',')
  const found = db
    .prepare(
      `SELECT ${keyList}, j.fullkey AS path, j.value AS value FROM ${table} t, json_tree(t.${column}) j
      WHERE (instr(t.${column},?1)>0 OR instr(t.${column},?2)>0) AND json_valid(t.${column})
        AND j.type='text' AND (substr(j.value,1,?3)=?4 OR j.value=?5)
        ${sessionId === null ? '' : 'AND t.session_id=?6'}`
    )
    .all(
      `"${OLD}`,
      `"${LEGACY_AGENT_SESSION_FRAME_PROVIDER}"`,
      OLD.length,
      OLD,
      LEGACY_AGENT_SESSION_FRAME_PROVIDER,
      ...(sessionId === null ? [] : [sessionId])
    )
  const idPaths = new Set(ids)
  const framePaths = new Set(frames)
  const byRow = new Map<string, { key: SqliteBindings; edits: string[] }>()
  for (const row of found) {
    const path = String(row.path)
    const value = String(row.value)
    const next = value.startsWith(OLD)
      ? idPaths.has(pattern(path)) && NEW + value.slice(OLD.length)
      : framePaths.has(pattern(path)) && AGENT_SESSION_FRAME_PROVIDER
    if (!next) {
      continue
    }
    const rowKey: SqliteBindings = key.map((_, index) => row[`k${index}`] ?? null)
    const id = JSON.stringify(rowKey)
    const entry = byRow.get(id) ?? { key: rowKey, edits: [] }
    entry.edits.push(path, next)
    byRow.set(id, entry)
  }
  const where = key.map((name) => `${name}=?`).join(' AND ')
  for (const { key: rowKey, edits } of byRow.values()) {
    const slots = Array.from({ length: edits.length / 2 }, () => '?,?').join(',')
    db.prepare(`UPDATE ${table} SET ${column}=json_replace(${column},${slots}) WHERE ${where}`).run(
      ...edits,
      ...rowKey
    )
  }
  counts.rows += byRow.size
  if (byRow.size > 0) {
    counts.tables.add(table)
  }
}

/** Compressed client forms are copies of the item; rename them the same way. */
function renameWireBlobs(
  db: Database.Database,
  { sessionId }: Scope,
  counts: JournalDomainLoftNamesCounts
): void {
  const rows = db
    .prepare(
      `SELECT rowid, wire_blob, wire_bytes FROM journal_items WHERE wire_version=? AND wire_blob IS NOT NULL
      ${sessionId === null ? '' : 'AND session_id=?'}`
    )
    .all(JOURNAL_COMPRESSED_WIRE_VERSION, ...(sessionId === null ? [] : [sessionId]))
  const update = db.prepare('UPDATE journal_items SET wire_blob=?, wire_bytes=? WHERE rowid=?')
  for (const row of rows) {
    const wire = decompressJournalWireBlob(row.wire_blob as Uint8Array, Number(row.wire_bytes))
    if (wire === null) {
      continue
    }
    const item: unknown = JSON.parse(wire)
    const renamed = currentJournalItemNames(item)
    if (renamed === item) {
      continue
    }
    const json = JSON.stringify(renamed)
    const bytes = Buffer.byteLength(json)
    // Without a smaller blob the reader falls back to the renamed payload.
    update.run(compressJournalWireJson(json, bytes), bytes, row.rowid)
    counts.rows += 1
    counts.tables.add('journal_items')
  }
}

/**
 * Renames every 1.7.x name in an open journal, inside the caller's transaction. Triggers are set
 * aside while it runs: the rows they derive are renamed too, and they would otherwise drop them.
 */
export function renameJournalDomainLoftNames(
  db: Database.Database,
  hooks: JournalDomainLoftNamesHooks = {},
  scope: Scope = { sessionId: null }
): JournalDomainLoftNamesCounts {
  const counts: JournalDomainLoftNamesCounts = { rows: 0, tables: new Set() }
  const triggers = db
    .prepare(`SELECT name, sql FROM sqlite_schema WHERE type='trigger' AND sql IS NOT NULL`)
    .all()
  for (const trigger of triggers) {
    db.exec(`DROP TRIGGER "${String(trigger.name)}"`)
  }
  for (const [table, columns] of ID_COLUMNS) {
    const present = columnsOf(db, table)
    const own = columns.filter((column) => present.has(column))
    if (own.length > 0 && (scope.sessionId === null || present.has('session_id'))) {
      renameIdColumns(db, table, own, scope, counts)
      hooks.afterTable?.(table)
    }
  }
  for (const json of JSON_COLUMNS) {
    const present = columnsOf(db, json.table)
    if (present.has(json.column) && (scope.sessionId === null || present.has('session_id'))) {
      renameJsonColumn(db, json, scope, counts)
      hooks.afterTable?.(`${json.table}.${json.column}`)
    }
  }
  if (columnsOf(db, 'journal_items').has('wire_blob')) {
    renameWireBlobs(db, scope, counts)
  }
  for (const trigger of triggers) {
    db.exec(String(trigger.sql))
  }
  return counts
}

/** A chat converted from an older journal after the upgrade gets the same names, in its writer transaction. */
export function renameJournalDomainChatLoftNames(db: Database.Database, sessionId: string): void {
  renameJournalDomainLoftNames(db, {}, { sessionId })
}
