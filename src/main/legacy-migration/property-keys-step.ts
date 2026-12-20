import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PROFILE_FILE_NAMES } from '../../shared/loft-persisted-names'
import {
  CURRENT_BY_LEGACY_PROFILE_DOMAIN,
  withCurrentPersistedKeys
} from '../../shared/loft-property-keys'
import { durableWriteTempPath, writeFileDurableSync } from '../filesystem/durable-file-write'
import SyncDatabase from '../sqlite/sync-database'
import { isProfileStateSplitDomain } from '../persistence/profile-state/document-parts/profile-state-document-parts'
import { hashProfileStatePayload } from '../persistence/profile-state/documents/profile-state-document-validation'
import type { MigrationStep, MigrationStepResult } from './migration-runner'
import {
  legacyHolderDeferral,
  profileDataFolders,
  type ProfileMigrationContext
} from './profile-file-steps'

// 1.7.x wrote these records with keys 1.8.0 renamed (LEGACY_PERSISTED_PROPERTY_KEYS); the 1.8.0
// schemas drop unknown keys, so the first write after load would lose them. Split profile state
// domains (worktreeMeta) and records outside the profile read both names instead.

const ENVIRONMENT_FILES = [
  PROFILE_FILE_NAMES.environments,
  PROFILE_FILE_NAMES.environmentSidecar,
  PROFILE_FILE_NAMES.wslHostDeployments
] as const
const MAX_JSON_BYTES = 4 * 1024 * 1024
export const PROFILE_STATE_DATABASE_FILE = 'profile-state.db'

function rewriteJsonFile(path: string, log: (message: string) => void): void {
  let text: string
  try {
    const stats = lstatSync(path)
    if (!stats.isFile() || stats.size > MAX_JSON_BYTES) {
      return
    }
    text = readFileSync(path, 'utf8')
  } catch {
    return
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    log(`left ${path}: not JSON`)
    return
  }
  const next = withCurrentPersistedKeys(parsed)
  if (next === parsed) {
    return
  }
  const mode = lstatSync(path).mode & 0o777
  writeFileDurableSync(durableWriteTempPath(path), path, JSON.stringify(next), mode)
  log(`renamed 1.7.x keys in ${path}`)
}

type DocumentRow = { domain: string; payload: string }

function migrateProfileStateDatabase(path: string, log: (message: string) => void): void {
  if (!existsSync(path)) {
    return
  }
  const db = new SyncDatabase(path, { timeout: 5000 })
  try {
    const table = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get('profile_state_documents')
    if (!table) {
      return
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      const rows = db
        .prepare('SELECT domain, payload FROM profile_state_documents')
        .all() as DocumentRow[]
      const domains = new Set(rows.map((row) => row.domain))
      const renamed = new Map<string, string>()
      for (const [legacy, current] of CURRENT_BY_LEGACY_PROFILE_DOMAIN) {
        if (!domains.has(legacy)) {
          continue
        }
        if (domains.has(current)) {
          log(`kept domain ${legacy} in ${path}: ${current} exists`)
          continue
        }
        db.prepare('UPDATE profile_state_documents SET domain = ? WHERE domain = ?').run(
          current,
          legacy
        )
        renamed.set(legacy, current)
        log(`renamed domain ${legacy} in ${path}`)
      }
      const update = db.prepare(
        'UPDATE profile_state_documents SET payload = ?, content_hash = ? WHERE domain = ?'
      )
      for (const row of rows) {
        const domain = renamed.get(row.domain) ?? row.domain
        if (isProfileStateSplitDomain(domain) || typeof row.payload !== 'string') {
          continue
        }
        let value: unknown
        try {
          value = JSON.parse(row.payload)
        } catch {
          continue
        }
        const next = withCurrentPersistedKeys(value)
        if (next === value) {
          continue
        }
        const payload = JSON.stringify(next)
        update.run(payload, hashProfileStatePayload(payload), domain)
        log(`renamed 1.7.x keys in ${path} domain ${domain}`)
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  } finally {
    db.close()
  }
}

function migratePropertyKeys(context: ProfileMigrationContext): MigrationStepResult {
  const deferral = legacyHolderDeferral(context)
  if (deferral) {
    return deferral
  }
  const log = (message: string): void => context.log(message)
  for (const dir of profileDataFolders(context.root)) {
    for (const file of ENVIRONMENT_FILES) {
      rewriteJsonFile(join(dir, file), log)
    }
    migrateProfileStateDatabase(join(dir, PROFILE_STATE_DATABASE_FILE), log)
  }
  return { status: 'done' }
}

export const PROPERTY_KEYS_STEP: MigrationStep<ProfileMigrationContext> = {
  id: '1.8.0/property-keys',
  run: migratePropertyKeys
}
