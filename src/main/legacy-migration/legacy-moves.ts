import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmdirSync,
  rmSync,
  type Stats
} from 'node:fs'
import { dirname, join } from 'node:path'
import { renameFileWithWindowsRetry } from '../../shared/file-write/windows-retry-file-operations'
import { MigrationBlockingError } from './migration-blocking-error'

// Every move writes the new name first (one atomic rename) and removes the old name after, so a
// crash at any point leaves data under one of the two names and a rerun finishes the job.

export type MoveOutcome =
  /** Nothing under the old name. */
  | 'absent'
  | 'moved'
  /** Both names existed and the new one is valid: the old copy was removed. */
  | 'dropped-old'
  /** Both names existed and the new one did not validate: both are left for a person to look at. */
  | 'kept-both'

export type MoveLog = (message: string) => void

function statOrNull(path: string): Stats | null {
  try {
    return lstatSync(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
}

const SQLITE_HEADER = 'SQLite format 3\0'

function readHeader(path: string, bytes: number): string {
  const fd = openSync(path, 'r')
  try {
    const buffer = Buffer.alloc(bytes)
    const read = readSync(fd, buffer, 0, bytes, 0)
    return buffer.subarray(0, read).toString('latin1')
  } finally {
    closeSync(fd)
  }
}

/** Whether `path` holds usable data: JSON parses, SQLite has its header, other files and folders exist. */
export function isValidAtNewName(path: string): boolean {
  try {
    const stats = statOrNull(path)
    if (!stats) {
      return false
    }
    if (stats.isDirectory() || stats.isSymbolicLink()) {
      return true
    }
    if (/\.json(?:\.bak)?$/u.test(path)) {
      JSON.parse(readFileSync(path, 'utf8'))
      return true
    }
    if (path.endsWith('.db')) {
      // A zero-byte database is what SQLite creates before its first write.
      return stats.size === 0 || readHeader(path, SQLITE_HEADER.length) === SQLITE_HEADER
    }
    return true
  } catch {
    return false
  }
}

function renameNow(from: string, to: string): void {
  mkdirSync(dirname(to), { recursive: true })
  renameFileWithWindowsRetry(from, to)
}

export type BothPresent =
  /** Default: the old copy goes only when it holds the same bytes as the new one. */
  | 'keep-unless-identical'
  /** 1.7.1 copied the file and kept writing the new one: the old copy goes once the new one is valid. */
  | 'drop-old-if-new-valid'

export type MoveOptions = {
  log?: MoveLog
  whenBothPresent?: BothPresent
  isValid?: (path: string) => boolean
}

function sameBytes(left: string, right: string): boolean {
  try {
    const a = lstatSync(left)
    const b = lstatSync(right)
    if (!a.isFile() || !b.isFile() || a.size !== b.size) {
      return false
    }
    return readFileSync(left).equals(readFileSync(right))
  } catch {
    return false
  }
}

/**
 * Moves a file, symlink or folder to its new name. When both names exist, folders merge entry by
 * entry and a file under the old name is removed only as `whenBothPresent` allows; otherwise both stay
 * and the conflict is logged, so data that could not be moved is never deleted.
 */
export function moveLegacyPath(from: string, to: string, options: MoveOptions = {}): MoveOutcome {
  const log = options.log ?? (() => {})
  const source = statOrNull(from)
  if (!source) {
    return 'absent'
  }
  const target = statOrNull(to)
  if (!target) {
    renameNow(from, to)
    return 'moved'
  }
  if (source.isDirectory() && !source.isSymbolicLink() && target.isDirectory()) {
    return mergeFolder(from, to, options)
  }
  const isValid = options.isValid ?? isValidAtNewName
  const drop =
    sameBytes(from, to) || (options.whenBothPresent === 'drop-old-if-new-valid' && isValid(to))
  if (drop) {
    rmSync(from, { recursive: true, force: true })
    return 'dropped-old'
  }
  log(`kept ${from}: ${to} also exists`)
  return 'kept-both'
}

function mergeFolder(from: string, to: string, options: MoveOptions): MoveOutcome {
  let keptBoth = false
  for (const entry of readdirSync(from)) {
    if (moveLegacyPath(join(from, entry), join(to, entry), options) === 'kept-both') {
      keptBoth = true
    }
  }
  if (keptBoth) {
    return 'kept-both'
  }
  try {
    rmdirSync(from)
  } catch (error) {
    // A process created a file in the old folder meanwhile; the next run moves it.
    if ((error as NodeJS.ErrnoException).code !== 'ENOTEMPTY') {
      throw error
    }
    return 'kept-both'
  }
  return 'moved'
}

const SQLITE_COMPANIONS = ['-wal', '-shm', '-journal'] as const

/** Moves a SQLite database with its journal files, main file last, so it is never paired with another's WAL. */
export function moveLegacyDatabase(
  from: string,
  to: string,
  options: Omit<MoveOptions, 'isValid'> = {}
): MoveOutcome {
  const log = options.log ?? (() => {})
  if (statOrNull(to)) {
    if (!statOrNull(from)) {
      return 'absent'
    }
    if (options.whenBothPresent !== 'drop-old-if-new-valid' || !isValidAtNewName(to)) {
      log(`kept ${from}: ${to} also exists`)
      return 'kept-both'
    }
    for (const suffix of SQLITE_COMPANIONS) {
      rmSync(from + suffix, { force: true })
    }
    rmSync(from, { force: true })
    return 'dropped-old'
  }
  if (!statOrNull(from)) {
    return 'absent'
  }
  let movedJournal = false
  for (const suffix of SQLITE_COMPANIONS) {
    // A journal already at the new name is one an interrupted run moved: keep it.
    if (statOrNull(from + suffix)) {
      renameNow(from + suffix, to + suffix)
      movedJournal = true
    }
  }
  try {
    renameNow(from, to)
  } catch (error) {
    // A database opened now would start without its journal and lose or tear its last writes.
    if (movedJournal) {
      throw new MigrationBlockingError(`moved the journal of ${from} but not the database`, {
        cause: error
      })
    }
    throw error
  }
  return 'moved'
}

/**
 * For files outside the profile (Codex homes, task folders, workspaces): moves `legacy` to `current`
 * in `dir` on first use and returns the current path. Errors leave the old file for the next use.
 */
export function adoptLegacyFile(dir: string, legacy: string, current: string): string {
  const to = join(dir, current)
  try {
    moveLegacyPath(join(dir, legacy), to, {
      log: (message) => console.warn(`[legacy-migration] ${message}`)
    })
  } catch (error) {
    console.warn(`[legacy-migration] could not move ${join(dir, legacy)}:`, error)
  }
  return to
}
