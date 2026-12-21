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
// A path that names one of Agent Loft's own old launchers, never an upstream Orca install.
const OWN_PATH_SEGMENT =
  /(^|[\\/])(Agent Loft[^\\/]*|\.agent-loft|agent-loft|\.orca)([\\/]|$)|[\\/]orca[\\/](cli|appimage)|(^|[\\/])\.local[\\/]bin[\\/]$|^[\\/]usr[\\/]local[\\/]bin[\\/]$/i
// The deb/rpm install root, case-sensitive: /opt/orca is the chemistry program's.
const OPT_INSTALL_PATH = /^[\\/]opt[\\/](Orca|orca-ide)[\\/]resources[\\/]bin[\\/]$/
// Words that take a command as their argument or lead into one.
const WRAPPERS = String.raw`(?:sudo(?:[ \t]+-\S+)*|nohup|exec|env|command|time|nice(?:[ \t]+-n[ \t]*\d+)?|xargs(?:[ \t]+-[A-Za-z]\S*(?:[ \t]+(?:\d+|\{\}))?)*|timeout(?:[ \t]+-\S+)*[ \t]+\d+\S*|then|do|else|!)`
const ENV_ASSIGNMENT = String.raw`[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\S*)`
// A command position: line start (with a list dash), a shell separator, `$(` or `sh -c`.
// An unquoted path is one shell word; spaces are allowed only in a quoted path that closes right after the name.
const SHELL_COMMAND = new RegExp(
  String.raw`(^[ \t]*(?:[-*][ \t]+)?|[;&|({\`\n]|\$\(|\b(?:ba|z|da)?sh[ \t]+-[a-z]*c[ \t]+)([ \t]*(?:(?:${ENV_ASSIGNMENT}|${WRAPPERS})[ \t]+)*)(?:(["'])(?:((?:[A-Za-z]:)?[^"'\n]*[\\/])(?:${OLD_NAMES})(?:\.exe|\.cmd)?\3|(?:${OLD_NAMES})(?:\.exe|\.cmd)?\3?)|((?:[A-Za-z]:)?(?:[^\s"'\`;&|()]*[\\/])?)(?:${OLD_NAMES})(?:\.exe|\.cmd)?)(?=[ \t]|$|[;&|)\`])`,
  'gm'
)

function renameCommandWord(
  match: string,
  lead: string,
  middle: string,
  quote: string | undefined,
  quotedPath: string | undefined,
  barePath: string | undefined
): string {
  const path = quotedPath ?? barePath
  if (path && !OWN_PATH_SEGMENT.test(path) && !OPT_INSTALL_PATH.test(path)) {
    return match
  }
  // A quoted path is one word that starts like a path, not `rm ~/.local/bin/`.
  if (quotedPath && !/^(?:[A-Za-z]:[\\/]|[\\/~$.])/.test(quotedPath)) {
    return match
  }
  const open = quote ?? ''
  const close = quote && match.endsWith(quote) ? quote : ''
  return `${lead}${middle}${open}${LOFT_CLI_COMMAND_NAME}${close}`
}

/** Shell text with every old launcher at a command position renamed; other text is returned as is. */
export function rewriteLegacyShellCommands(text: string): string {
  if (!text.includes(LEGACY_CLI_COMMAND)) {
    return text
  }
  return text
    .replaceAll(LEGACY_CLI_SHELL_LAUNCHER, LOFT_CLI_SHELL_LAUNCHER)
    .replace(SHELL_COMMAND, renameCommandWord)
}

// Verbs of the 1.7.x CLI's two-level commands; a word after `orca <subcommand>` that is not one
// of these (`orca repo has`, `orca agent mode`) is prose.
const SECOND_LEVEL_VERBS =
  'check|send|reply|ask|brief|task-update|worker-start|worker-show|worker-stop|list|ls|ps|create|show|run|runs|read|add|remove|edit|get|launch|open|update|comment|set|split|close|stop|wait|focus|rename|delete|cancel-run|trigger-options|info|install|start|status'
const PROSE_COMMAND = new RegExp(
  String.raw`(?<![\w./\\-])(?:${OLD_NAMES})(?=[ \t]+(?:${SUBCOMMANDS})[ \t]+(?:-{1,2}[A-Za-z<]|<|(?:${SECOND_LEVEL_VERBS})(?![\w-])))`,
  'g'
)
const CODE_SPAN = /(```[^\n]*\n[\s\S]*?```|`[^`\n]+`)/g

/** Prose with the old command renamed inside code spans and fences, and where a real subcommand follows. */
export function rewriteLegacyPromptCommands(text: string): string {
  if (!text.includes(LEGACY_CLI_COMMAND)) {
    return text
  }
  return text
    .split(CODE_SPAN)
    .map((part, index) =>
      index % 2 === 1 ? rewriteCodeSpan(part) : part.replace(PROSE_COMMAND, LOFT_CLI_COMMAND_NAME)
    )
    .join('')
}

function rewriteCodeSpan(span: string): string {
  if (span.startsWith('```')) {
    const lineEnd = span.indexOf('\n') + 1
    const body = span.slice(lineEnd, -3)
    return `${span.slice(0, lineEnd)}${rewriteLegacyShellCommands(body)}\`\`\``
  }
  return `\`${rewriteLegacyShellCommands(span.slice(1, -1))}\``
}

type Rewriter = (text: string) => string

// Fields that hold a shell command line, and fields that hold prose an agent reads.
const SHELL_KEYS = new Set(['command'])
const SHELL_CONTAINER_KEYS = new Set(['agentCmdOverrides', 'scripts'])
const PROSE_KEYS = new Set(['prompt'])

/** The value with command fields rewritten; the same object when nothing changed. */
export function rewriteLegacyCliCommandsDeep(
  value: unknown,
  mode: Rewriter | null = null,
  key = ''
): unknown {
  if (typeof value === 'string') {
    const rewrite =
      mode ??
      (SHELL_KEYS.has(key)
        ? rewriteLegacyShellCommands
        : PROSE_KEYS.has(key)
          ? rewriteLegacyPromptCommands
          : null)
    return rewrite ? rewrite(value) : value
  }
  if (Array.isArray(value)) {
    const argv = mode || SHELL_KEYS.has(key) ? rewriteLegacyArgv(value) : [...value]
    // An argv's own words are never shell text.
    const itemKey = mode ? key : ''
    const items = argv.map((item) => rewriteLegacyCliCommandsDeep(item, mode, itemKey))
    return items.every((item, index) => item === value[index]) ? value : items
  }
  if (value !== null && typeof value === 'object') {
    let changed = false
    const next: Record<string, unknown> = {}
    for (const [childKey, item] of Object.entries(value)) {
      const childMode = SHELL_CONTAINER_KEYS.has(key) ? rewriteLegacyShellCommands : mode
      const rewritten = rewriteLegacyCliCommandsDeep(item, childMode, childKey)
      changed ||= rewritten !== item
      next[childKey] = rewritten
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
