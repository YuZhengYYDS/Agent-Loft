import { randomUUID } from 'node:crypto'
import {
  chmodSync,
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  linkSync,
  lstatSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import {
  LEGACY_RUNTIME_METADATA_FILE,
  PRIMARY_RUNTIME_METADATA_FILE
} from '../../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import {
  LEGACY_WRITTEN_DIGESTS_FOLDER,
  WRITTEN_DIGESTS_FOLDER
} from '../../skills/bundled-skill-install/bundled-skill-written-digests'
import {
  LEGACY_CLAUDE_USAGE_FILE,
  LEGACY_CODEX_USAGE_FILE,
  LEGACY_DEVICES_FILE,
  LEGACY_E2EE_KEYPAIR_FILE,
  LEGACY_EPHEMERAL_VM_RUNTIMES_FILE,
  LEGACY_EPHEMERAL_VM_RUNTIMES_WAL_FILE,
  LEGACY_GITHUB_CACHE_DB_FILE,
  LEGACY_OPENCODE_USAGE_FILE,
  LEGACY_PROFILE_INDEX_BACKUP_FILE,
  LEGACY_PROFILE_INDEX_FILE,
  LEGACY_SECRET_PROTECTION_FILE,
  LEGACY_STATS_FILE,
  LEGACY_USAGE_READINGS_FILE,
  LEGACY_USAGE_WORKTREE_HISTORY_FILE,
  LEGACY_WORKSPACE_CLEANUP_PROGRESS_FILE,
  LEGACY_WORKSPACE_CLEANUP_RUNS_FILE,
  LEGACY_WORKTREE_REMOVALS_FILE
} from '../../../shared/legacy/orca-persisted-names'

// Data files Agent Loft <=1.7.0 wrote in the profile root, each with the name it has now. They are
// copied, not moved, so a rollback to 1.7.0 still finds them; remove the old copies after 1.8.0.
// The instance lock (orcad.lock) is held next to the new one, see acquireOrcadInstanceLock.
export const PROFILE_ROOT_COPIES: readonly (readonly [string, string])[] = [
  [LEGACY_PROFILE_INDEX_FILE, 'agent-loft-profile-index.json'],
  // Read when the main index is damaged.
  [LEGACY_PROFILE_INDEX_BACKUP_FILE, 'agent-loft-profile-index.json.bak'],
  [LEGACY_E2EE_KEYPAIR_FILE, 'agent-loft-e2ee-keypair.json'],
  [LEGACY_STATS_FILE, 'agent-loft-stats.json'],
  [LEGACY_USAGE_READINGS_FILE, 'agent-loft-usage-readings.json'],
  [LEGACY_USAGE_WORKTREE_HISTORY_FILE, 'agent-loft-usage-worktree-history.json'],
  [LEGACY_CLAUDE_USAGE_FILE, 'agent-loft-claude-usage.json'],
  [LEGACY_CODEX_USAGE_FILE, 'agent-loft-codex-usage.json'],
  [LEGACY_OPENCODE_USAGE_FILE, 'agent-loft-opencode-usage.json'],
  [LEGACY_DEVICES_FILE, 'agent-loft-devices.json'],
  [LEGACY_EPHEMERAL_VM_RUNTIMES_FILE, 'agent-loft-ephemeral-vm-runtimes.json'],
  [LEGACY_EPHEMERAL_VM_RUNTIMES_WAL_FILE, 'agent-loft-ephemeral-vm-runtimes-write-ahead.json']
]

// The same for every profiles/<id> folder.
export const PROFILE_FOLDER_COPIES: readonly (readonly [string, string])[] = [
  [LEGACY_SECRET_PROTECTION_FILE, 'agent-loft-secret-protection.json'],
  [LEGACY_WORKTREE_REMOVALS_FILE, 'agent-loft-worktree-removals.json'],
  [LEGACY_WORKSPACE_CLEANUP_RUNS_FILE, 'agent-loft-workspace-cleanup-runs.json'],
  [LEGACY_WORKSPACE_CLEANUP_PROGRESS_FILE, 'agent-loft-workspace-cleanup-progress.json'],
  [LEGACY_GITHUB_CACHE_DB_FILE, 'agent-loft-github-cache.db']
]

const SQLITE_COMPANIONS = ['-wal', '-shm', '-journal']

function companionSuffixes(legacy: string): readonly string[] {
  return legacy.endsWith('.db') ? SQLITE_COMPANIONS : []
}
/** Written once a folder's 1.7.0 files are copied; later starts copy nothing. */
export const LEGACY_COPY_MARKER = '.agent-loft-1.7.1-names-copied'

function mtimeOrNull(path: string): number | null {
  try {
    return lstatSync(path).mtimeMs
  } catch {
    return null
  }
}

function moveOrDrop(from: string, to: string | null): void {
  try {
    if (to) {
      renameSync(from, to)
    } else {
      unlinkSync(from)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[profile-files] Could not move ${from}:`, error)
    }
  }
}

/** Moves a file only the running app uses (runtime metadata) to its new name; the newer copy wins. */
export function renameLegacyFile(dir: string, legacy: string, current: string): void {
  const from = join(dir, legacy)
  const to = join(dir, current)
  const legacyMtime = mtimeOrNull(from)
  if (legacyMtime === null) {
    return
  }
  const currentMtime = mtimeOrNull(to)
  moveOrDrop(from, currentMtime === null || legacyMtime > currentMtime ? to : null)
}

const STAGED = /^(.+)\.copying-(\d+)-[0-9a-f-]{36}$/

function stagedName(to: string): string {
  return `${to}.copying-${process.pid}-${randomUUID()}`
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Removes copies a crashed start staged for one of `targets` in `dir`; a live process's are left alone. */
export function removeAbandonedCopies(dir: string, targets: ReadonlySet<string>): void {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return
  }
  for (const entry of entries) {
    const match = STAGED.exec(entry)
    if (match && targets.has(match[1]) && !processIsAlive(Number(match[2]))) {
      rmSync(join(dir, entry), { recursive: true, force: true })
    }
  }
}

/** Copies `from` to `to` through a staged file, with `from`'s permission bits; never replaces `to`. */
function copyAtomically(from: string, to: string): void {
  const staged = stagedName(to)
  try {
    copyFileSync(from, staged, constants.COPYFILE_EXCL)
    chmodSync(staged, statSync(from).mode & 0o7777)
    linkSync(staged, to)
  } finally {
    rmSync(staged, { force: true })
  }
}

/** Copies one 1.7.0 file to its new name when only the old one exists; the old file stays for a rollback. */
export function copyLegacyFile(dir: string, legacy: string, current: string): void {
  const from = join(dir, legacy)
  const to = join(dir, current)
  if (!existsSync(from) || existsSync(to)) {
    return
  }
  // A database is copied with its journal files, main file last, so it is never paired with another's WAL.
  const companions = companionSuffixes(legacy)
  for (const suffix of companions) {
    // Leftovers of an interrupted copy: the main file is missing, so nothing opened them.
    rmSync(to + suffix, { force: true })
    if (existsSync(from + suffix)) {
      copyAtomically(from + suffix, to + suffix)
    }
  }
  copyAtomically(from, to)
}

function copyLegacyFiles(dir: string, names: readonly (readonly [string, string])[]): void {
  const marker = join(dir, LEGACY_COPY_MARKER)
  if (existsSync(marker)) {
    return
  }
  const targets = names.flatMap(([legacy, current]) => [
    current,
    ...companionSuffixes(legacy).map((suffix) => current + suffix)
  ])
  removeAbandonedCopies(dir, new Set(targets))
  let complete = true
  for (const [legacy, current] of names) {
    try {
      copyLegacyFile(dir, legacy, current)
    } catch (error) {
      complete = false
      console.warn(`[profile-files] Could not copy ${join(dir, legacy)}:`, error)
    }
  }
  if (complete) {
    try {
      writeFileSync(marker, '', { mode: 0o600 })
    } catch (error) {
      console.warn(`[profile-files] Could not mark ${dir} as copied:`, error)
    }
  }
}

/** Run before the profile's files are read, while this process holds the profile lock. */
export function migrateLegacyProfileFileNames(userDataPath: string): void {
  renameLegacyFile(userDataPath, LEGACY_RUNTIME_METADATA_FILE, PRIMARY_RUNTIME_METADATA_FILE)
  copyLegacyFiles(userDataPath, PROFILE_ROOT_COPIES)
  let profiles: string[] = []
  try {
    profiles = readdirSync(join(userDataPath, 'profiles'))
  } catch {
    return
  }
  for (const profile of profiles) {
    const dir = join(userDataPath, 'profiles', profile)
    try {
      if (!lstatSync(dir).isDirectory()) {
        continue
      }
    } catch {
      continue
    }
    copyLegacyFiles(dir, PROFILE_FOLDER_COPIES)
  }
}

/** Folders Agent Loft <=1.7.0 made in the home folder, copied; a folder already at the new name is kept. */
export function migrateLegacyHomeFolderNames(homeDirectory: string): void {
  const agents = join(homeDirectory, '.agents')
  const from = join(agents, LEGACY_WRITTEN_DIGESTS_FOLDER)
  const to = join(agents, WRITTEN_DIGESTS_FOLDER)
  const staged = stagedName(to)
  try {
    removeAbandonedCopies(agents, new Set([WRITTEN_DIGESTS_FOLDER]))
    if (lstatSync(from).isDirectory() && !existsSync(to)) {
      cpSync(from, staged, { recursive: true, preserveTimestamps: true, errorOnExist: true })
      renameSync(staged, to)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[profile-files] Could not copy ${from}:`, error)
    }
  } finally {
    rmSync(staged, { recursive: true, force: true })
  }
}
