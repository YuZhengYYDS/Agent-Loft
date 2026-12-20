import type SyncDatabase from '../../sqlite/sync-database'
import {
  LEGACY_IDENTITY_SESSION_COLUMN,
  LEGACY_IDENTITY_SESSION_INDEX
} from '../../../shared/legacy/orca-persisted-names'

/** 1.7.x files name the id column after the old product; RENAME COLUMN also fixes the foreign key. */
export function renameLegacySessionColumn(db: SyncDatabase): void {
  for (const table of ['identities', 'provider_links']) {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
    if (columns.some((column) => column.name === LEGACY_IDENTITY_SESSION_COLUMN)) {
      db.exec(
        `ALTER TABLE ${table} RENAME COLUMN ${LEGACY_IDENTITY_SESSION_COLUMN} TO loft_session_id`
      )
    }
  }
  db.exec(`DROP INDEX IF EXISTS ${LEGACY_IDENTITY_SESSION_INDEX}`)
}
