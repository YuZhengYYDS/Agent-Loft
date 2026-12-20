import type Database from '../../../sqlite/sync-database'
import { runJournalTransaction } from './journal-database'
import { JOURNAL_DOMAIN_SCHEMA_001 } from './journal-domain-schema-001'
import { ensureJournalConnectorRepliesSchema } from '../connector-replies/journal-connector-replies-schema'
import { ensureJournalRetirePending } from './journal-retire-pending'
import { ensureJournalTextTailTable } from './journal-text-tail-schema'
import { ensureJournalLookupIndexes } from './journal-submission-window-indexes'
import { ensureJournalPromptEligibility } from './journal-prompt-eligibility'
import { ensureRewindCheckpointsTable } from '../../checkpoints/rewind-checkpoint-sqlite'
import { ensureJournalQueueHoldColumns } from './journal-queue-hold-columns'
import { ensureAgentSessionBackgroundTable } from '../../../runtime/agent-session/records/agent-session-background-meta'
import {
  renameJournalDomainLoftNames,
  type JournalDomainLoftNamesCounts,
  type JournalDomainLoftNamesHooks
} from './journal-domain-loft-names'

/** 3: 1.8.0 item ids and frame provider (1.7.x opens it read-only). */
export const JOURNAL_DOMAIN_SCHEMA_VERSION = 3

/** The domain database starts at one frozen schema; shipped source formats import separately. */
export function migrateJournalDomainSchema(db: Database.Database): void {
  const stored = Number(db.pragma('user_version', { simple: true }))
  if (stored > JOURNAL_DOMAIN_SCHEMA_VERSION) {
    throw new Error('journal domain schema is newer than this writer')
  }
  if (stored < 1) {
    runJournalTransaction(db, () => {
      db.exec(JOURNAL_DOMAIN_SCHEMA_001)
      db.pragma(`user_version = ${JOURNAL_DOMAIN_SCHEMA_VERSION}`)
    })
  } else {
    migrateJournalDomainLoftNames(db)
  }
  ensureJournalAdditiveColumns(db)
  ensureJournalQueueHoldColumns(db)
  ensureJournalTextTailTable(db)
  ensureJournalLookupIndexes(db, stored < 1)
  ensureJournalPromptEligibility(db)
  ensureJournalConnectorRepliesSchema(db)
  ensureRewindCheckpointsTable(db)
  ensureAgentSessionBackgroundTable(db)
  ensureJournalRetirePending(db, (run) => runJournalTransaction(db, run))
}

/** A 1.7.x journal (schema 1 or 2) to schema 3 in one transaction; null when it is not one. */
export function migrateJournalDomainLoftNames(
  db: Database.Database,
  hooks?: JournalDomainLoftNamesHooks
): JournalDomainLoftNamesCounts | null {
  const stored = Number(db.pragma('user_version', { simple: true }))
  if (stored < 1 || stored >= JOURNAL_DOMAIN_SCHEMA_VERSION) {
    return null
  }
  return runJournalTransaction(db, () => {
    if (stored === 1) {
      db.exec('ALTER TABLE journal_items ADD COLUMN wire_version INTEGER')
    }
    const counts = renameJournalDomainLoftNames(db, hooks)
    db.pragma(`user_version = ${JOURNAL_DOMAIN_SCHEMA_VERSION}`)
    return counts
  })
}

const ADDITIVE_COLUMNS = [
  ['journal_items', 'launch_account_json', 'TEXT'],
  ['journal_items', 'output_blob', 'BLOB'],
  ['journal_items', 'wire_blob', 'BLOB'],
  ['journal_items', 'item_owner_json', 'TEXT'],
  ['journal_queue_cards', 'item_owner_json', 'TEXT']
] as const

/** Added without a user_version change: released builds name their columns and never read them. */
function ensureJournalAdditiveColumns(db: Database.Database): void {
  for (const [table, column, type] of ADDITIVE_COLUMNS) {
    const present = db
      .prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name='${column}'`)
      .get()
    if (!present) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`)
    }
  }
}
