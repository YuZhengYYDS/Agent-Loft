import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  LEGACY_CLI_COMMAND,
  LEGACY_CLI_SHELL_LAUNCHER,
  LEGACY_IDE_CLI_COMMAND
} from '../../shared/legacy/orca-persisted-names'
import { LOFT_CLI_SHELL_LAUNCHER } from '../../shared/cli/orca-cli-display-command'
import { LOFT_CLI_COMMAND_NAME } from '../../shared/cli/orca-cli-command-name'
import { hashProfileStatePayload } from '../persistence/profile-state/documents/profile-state-document-validation'
import SyncDatabase from '../sqlite/sync-database'
import { CLI_COMMAND_NAMES } from '../startup/cli-launch/cli-command-names'
import type { MigrationStep, MigrationStepResult } from './migration-runner'
import {
  legacyHolderDeferral,
  profileDataFolders,
  type ProfileMigrationContext
} from './profile-file-steps'

// 1.7.x stored command lines that run the CLI as `orca` (a Linux or SSH host's name, an agent's
// own text, a person's script). 1.8.0 has no such command, so these would fail where they run.

/** Profile-state domains whose strings are commands or prompts that run commands. */
const COMMAND_DOMAINS = ['automations', 'settings', 'repos'] as const
export const PROFILE_STATE_DATABASE_FILE = 'profile-state.db'

const OLD_NAMES = [LEGACY_IDE_CLI_COMMAND, LEGACY_CLI_COMMAND].join('|')
const SUBCOMMANDS = CLI_COMMAND_NAMES.join('|')
// A command position: line start, a shell separator, an opening quote or backtick, or a verb that
// introduces a command. A bare word in prose ("the orca status badge") never matches.
const OLD_COMMAND = new RegExp(
  String.raw`(^|[\n\r;&|(\`'"]|\$\(|\b(?:run|Run|use|Use|type|Type|call|Call|execute|try|Try|then|do)\s+)([ \t]*)(?:${OLD_NAMES})(?=\s+(?:${SUBCOMMANDS})(?![\w-]))`,
  'gm'
)

/** The text with every old command position naming agent-loft; unchanged text is returned as is. */
export function rewriteLegacyCliCommands(text: string): string {
  if (!text.includes(LEGACY_CLI_COMMAND)) {
    return text
  }
  return text
    .replaceAll(LEGACY_CLI_SHELL_LAUNCHER, LOFT_CLI_SHELL_LAUNCHER)
    .replace(OLD_COMMAND, (_match, lead: string, space: string) => {
      return `${lead}${space}${LOFT_CLI_COMMAND_NAME}`
    })
}

/** The value with every string rewritten; the same object when nothing changed. */
export function rewriteLegacyCliCommandsDeep(value: unknown): unknown {
  if (typeof value === 'string') {
    return rewriteLegacyCliCommands(value)
  }
  if (Array.isArray(value)) {
    // An argv: the program name alone, followed by a subcommand.
    const argv = rewriteLegacyArgv(value)
    const items = argv.map(rewriteLegacyCliCommandsDeep)
    return items.every((item, index) => item === value[index]) ? value : items
  }
  if (value !== null && typeof value === 'object') {
    let changed = false
    const next: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      const rewritten = rewriteLegacyCliCommandsDeep(item)
      changed ||= rewritten !== item
      next[key] = rewritten
    }
    return changed ? next : value
  }
  return value
}

function rewriteLegacyArgv(value: readonly unknown[]): unknown[] {
  const [program, subcommand] = value
  return typeof program === 'string' &&
    (program === LEGACY_CLI_COMMAND || program === LEGACY_IDE_CLI_COMMAND) &&
    typeof subcommand === 'string' &&
    (CLI_COMMAND_NAMES as readonly string[]).includes(subcommand)
    ? [LOFT_CLI_COMMAND_NAME, ...value.slice(1)]
    : [...value]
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
        .prepare(
          `SELECT domain, payload FROM profile_state_documents WHERE domain IN (${COMMAND_DOMAINS.map(() => '?').join(',')})`
        )
        .all(...COMMAND_DOMAINS) as DocumentRow[]
      const update = db.prepare(
        'UPDATE profile_state_documents SET payload = ?, content_hash = ? WHERE domain = ?'
      )
      for (const row of rows) {
        if (typeof row.payload !== 'string' || !row.payload.includes(LEGACY_CLI_COMMAND)) {
          continue
        }
        let value: unknown
        try {
          value = JSON.parse(row.payload)
        } catch {
          continue
        }
        const next = rewriteLegacyCliCommandsDeep(value)
        if (next === value) {
          continue
        }
        const payload = JSON.stringify(next)
        update.run(payload, hashProfileStatePayload(payload), row.domain)
        log(`renamed the orca command in ${path} domain ${row.domain}`)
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

function migrateCliCommandNames(context: ProfileMigrationContext): MigrationStepResult {
  const deferral = legacyHolderDeferral(context)
  if (deferral) {
    return deferral
  }
  for (const dir of profileDataFolders(context.root)) {
    migrateProfileStateDatabase(join(dir, PROFILE_STATE_DATABASE_FILE), (message) =>
      context.log(message)
    )
  }
  return { status: 'done' }
}

export const CLI_COMMAND_NAMES_STEP: MigrationStep<ProfileMigrationContext> = {
  id: '1.8.0/cli-command-names',
  run: migrateCliCommandNames
}
