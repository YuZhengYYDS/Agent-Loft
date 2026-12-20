import { existsSync } from 'node:fs'
import SyncDatabase from '../sqlite/sync-database'
import { migrateSqliteSchema } from '../sqlite/sqlite-schema-write-floor'
import { BOT_ITEMS_MIGRATIONS } from '../bots/bot-items-schema'
import { botItemsStoreFile } from '../bots/bot-items-input'
import { orchestrationDbFile } from '../runtime/orchestration/db/orchestration-db-file'
import { applyOrchestrationLoftNamesOnOpen } from '../runtime/orchestration/db/schema/migrate-v59-loft-names'
import type { MigrationStep, MigrationStepResult } from './migration-runner'
import {
  legacyHolderDeferral,
  profileDataFolders,
  type ProfileMigrationContext
} from './profile-file-steps'

// Each database's 1.8.0 names in one transaction, before any process opens it. Both databases also
// migrate on open, for a copy or another host's file this runner never saw.

function withDatabase(path: string, migrate: (db: SyncDatabase) => void): void {
  if (!existsSync(path)) {
    return
  }
  const db = new SyncDatabase(path, { timeout: 5000 })
  try {
    migrate(db)
  } finally {
    db.close()
  }
}

function migrateDatabases(context: ProfileMigrationContext): MigrationStepResult {
  const deferral = legacyHolderDeferral(context)
  if (deferral) {
    return deferral
  }
  for (const dir of profileDataFolders(context.root)) {
    const orchestration = orchestrationDbFile(dir)
    withDatabase(orchestration, (db) => {
      const started = Date.now()
      if (applyOrchestrationLoftNamesOnOpen(db)) {
        context.log(`renamed 1.7.x names in ${orchestration} (${Date.now() - started} ms)`)
      }
    })
    withDatabase(botItemsStoreFile(dir), (db) => {
      migrateSqliteSchema(db, BOT_ITEMS_MIGRATIONS)
    })
  }
  return { status: 'done' }
}

export const DATABASE_STEP: MigrationStep<ProfileMigrationContext> = {
  id: '1.8.0/databases',
  run: migrateDatabases
}
