import { existsSync } from 'node:fs'
import SyncDatabase from '../sqlite/sync-database'
import { journalDomainDatabasePath } from '../native-chat/agent-session-journal/database/journal-host-database'
import { migrateJournalDomainLoftNames } from '../native-chat/agent-session-journal/database/journal-domain-migrations'
import type { JournalDomainLoftNamesHooks } from '../native-chat/agent-session-journal/database/journal-domain-loft-names'
import type { MigrationStep, MigrationStepResult } from './migration-runner'
import {
  legacyHolderDeferral,
  profileDataFolders,
  type ProfileMigrationContext
} from './profile-file-steps'

// The chat journal's `orca:` item ids and frame provider, in one transaction per journal, before any
// process opens it. The journal also migrates on open, for a copy or a host this runner never saw.

export function migrateJournalNames(
  context: ProfileMigrationContext,
  hooks?: JournalDomainLoftNamesHooks
): MigrationStepResult {
  const deferral = legacyHolderDeferral(context)
  if (deferral) {
    return deferral
  }
  for (const dir of profileDataFolders(context.root)) {
    const path = journalDomainDatabasePath(dir)
    if (!existsSync(path)) {
      continue
    }
    const db = new SyncDatabase(path, { timeout: 5000 })
    try {
      const started = Date.now()
      const counts = migrateJournalDomainLoftNames(db, hooks)
      if (counts) {
        context.log(
          `renamed 1.7.x item ids in ${path}: ${counts.rows} rows in ${counts.tables.size} tables (${Date.now() - started} ms)`
        )
      }
    } finally {
      db.close()
    }
  }
  return { status: 'done' }
}

export const JOURNAL_NAMES_STEP: MigrationStep<ProfileMigrationContext> = {
  id: '1.8.0/journal-item-ids',
  run: (context) => migrateJournalNames(context)
}
