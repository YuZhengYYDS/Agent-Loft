import { existsSync, lstatSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { PROFILE_FILE_NAMES } from '../../shared/loft-persisted-names'
import { durableWriteTempPath, writeFileDurableSync } from '../filesystem/durable-file-write'
import SyncDatabase from '../sqlite/sync-database'
import {
  rewriteMovedPaths,
  rewriteMovedPathString,
  type WorkspaceMove
} from './workspace-move-paths'

const MAX_JSON_BYTES = 8 * 1024 * 1024

// Profile files and databases that remember a workspace by path; the profile state itself is
// rewritten when it loads (`loaded-workspace-moves.ts`).
const JSON_FILES = [
  PROFILE_FILE_NAMES.usageWorktreeHistory,
  PROFILE_FILE_NAMES.worktreeRemovals,
  PROFILE_FILE_NAMES.workspaceCleanupRuns,
  PROFILE_FILE_NAMES.workspaceCleanupProgress,
  'codex-project-trust-created.json'
] as const

const DATABASE_COLUMNS: readonly {
  file: string
  tables: Record<string, readonly string[]> | null
  columns: readonly string[]
}[] = [
  { file: 'orchestration.db', tables: null, columns: ['worktree_id', 'remote_worktree_id'] },
  { file: 'agent-session-domain.db', tables: { journal_rewind_checkpoints: ['cwd'] }, columns: [] }
]

type Log = (message: string) => void

function rewriteJsonFile(path: string, moves: readonly WorkspaceMove[], log: Log): void {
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
    return
  }
  const next = rewriteMovedPaths(parsed, moves)
  if (next === parsed) {
    return
  }
  writeFileDurableSync(
    durableWriteTempPath(path),
    path,
    JSON.stringify(next),
    lstatSync(path).mode & 0o777
  )
  log(`updated workspace paths in ${path}`)
}

function quote(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`
}

function rewriteDatabase(
  path: string,
  spec: (typeof DATABASE_COLUMNS)[number],
  moves: readonly WorkspaceMove[],
  log: Log
): void {
  if (!existsSync(path)) {
    return
  }
  const db = new SyncDatabase(path, { timeout: 5000 })
  try {
    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]
    )
      .map((row) => row.name)
      .filter((name) => !name.startsWith('sqlite_'))
    const targets: { table: string; column: string }[] = []
    for (const table of tables) {
      const wanted = spec.tables ? spec.tables[table] : spec.columns
      if (!wanted || wanted.length === 0) {
        continue
      }
      const present = new Set(
        (db.prepare(`PRAGMA table_info(${quote(table)})`).all() as { name: string }[]).map(
          (column) => column.name
        )
      )
      for (const column of wanted) {
        if (present.has(column)) {
          targets.push({ table, column })
        }
      }
    }
    if (targets.length === 0) {
      return
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      let rows = 0
      for (const { table, column } of targets) {
        const select = db.prepare(
          `SELECT DISTINCT ${quote(column)} AS value FROM ${quote(table)} WHERE instr(${quote(column)}, ?) > 0`
        )
        const update = db.prepare(
          `UPDATE ${quote(table)} SET ${quote(column)} = ? WHERE ${quote(column)} = ?`
        )
        for (const move of moves) {
          for (const { value } of select.all(move.from) as { value: unknown }[]) {
            if (typeof value !== 'string') {
              continue
            }
            const next = rewriteMovedPathString(value, moves)
            if (next !== value) {
              rows += Number(update.run(next, value).changes)
            }
          }
        }
      }
      db.exec('COMMIT')
      if (rows > 0) {
        log(`updated ${rows} workspace path rows in ${path}`)
      }
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  } finally {
    db.close()
  }
}

function decodeName(name: string): string | null {
  try {
    return decodeURIComponent(name)
  } catch {
    return null
  }
}

/** A terminal's history folder is named by its id, which holds the workspace path. */
function moveTerminalHistory(dir: string, moves: readonly WorkspaceMove[], log: Log): void {
  const root = join(dir, 'terminal-history')
  let names: string[]
  try {
    names = readdirSync(root)
  } catch {
    return
  }
  for (const name of names) {
    const decoded = decodeName(name)
    if (decoded === null) {
      continue
    }
    const renamed = rewriteMovedPathString(decoded, moves)
    let folder = join(root, name)
    if (renamed !== decoded) {
      const target = join(root, encodeURIComponent(renamed))
      if (existsSync(target)) {
        log(`kept terminal history ${name}: ${target} exists`)
        continue
      }
      renameSync(folder, target)
      folder = target
    }
    try {
      for (const file of readdirSync(folder)) {
        if (file.endsWith('.json')) {
          rewriteJsonFile(join(folder, file), moves, log)
        }
      }
    } catch {}
  }
}

/** Throws when any store could not be rewritten: the step then runs again on the next start. */
export function rewriteWorkspaceStores(
  folders: readonly string[],
  moves: readonly WorkspaceMove[],
  log: Log
): void {
  if (moves.length === 0) {
    return
  }
  const failures: unknown[] = []
  const attempt = (label: string, action: () => void): void => {
    try {
      action()
    } catch (error) {
      failures.push(error)
      log(`could not update ${label}: ${String(error)}`)
    }
  }
  for (const dir of folders) {
    for (const file of JSON_FILES) {
      attempt(join(dir, file), () => rewriteJsonFile(join(dir, file), moves, log))
    }
    for (const spec of DATABASE_COLUMNS) {
      attempt(join(dir, spec.file), () => rewriteDatabase(join(dir, spec.file), spec, moves, log))
    }
    attempt(join(dir, 'terminal-history'), () => moveTerminalHistory(dir, moves, log))
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, 'workspace paths were not updated everywhere')
  }
}
