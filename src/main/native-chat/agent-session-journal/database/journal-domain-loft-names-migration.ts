import type Database from '../../../sqlite/sync-database'
import {
  renameJournalDomainLoftNames,
  type JournalDomainLoftNamesCounts,
  type JournalDomainLoftNamesHooks
} from './journal-domain-loft-names'

// Kept apart from the journal's open path so the CLI's startup migrations stay light.

/** 3: 1.8.0 item ids and frame provider (1.7.x opens it read-only). */
export const JOURNAL_DOMAIN_SCHEMA_VERSION = 3
export const JOURNAL_DOMAIN_DATABASE_FILE = 'agent-session-domain.db'

/** A 1.7.x journal (schema 1 or 2) to schema 3 in one transaction; null when it is not one. */
export function migrateJournalDomainLoftNames(
  db: Database.Database,
  hooks?: JournalDomainLoftNamesHooks
): JournalDomainLoftNamesCounts | null {
  const stored = Number(db.pragma('user_version', { simple: true }))
  if (stored < 1 || stored >= JOURNAL_DOMAIN_SCHEMA_VERSION) {
    return null
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    if (stored === 1) {
      db.exec('ALTER TABLE journal_items ADD COLUMN wire_version INTEGER')
    }
    const counts = renameJournalDomainLoftNames(db, hooks)
    db.pragma(`user_version = ${JOURNAL_DOMAIN_SCHEMA_VERSION}`)
    db.exec('COMMIT')
    return counts
  } catch (error) {
    if (db.isTransaction) {
      db.exec('ROLLBACK')
    }
    throw error
  }
}
