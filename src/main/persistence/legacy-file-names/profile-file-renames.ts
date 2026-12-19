import { existsSync, lstatSync, readdirSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import {
  LEGACY_RUNTIME_METADATA_FILE,
  PRIMARY_RUNTIME_METADATA_FILE
} from '../../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import {
  LEGACY_WRITTEN_DIGESTS_FOLDER,
  WRITTEN_DIGESTS_FOLDER
} from '../../skills/bundled-skill-install/bundled-skill-written-digests'

// Names Agent Loft <=1.7.0 wrote in the profile root, each with the name it has now.
// The instance lock (orcad.lock) moves only inside acquireOrcadInstanceLock, never under a holder.
export const PROFILE_ROOT_RENAMES: readonly (readonly [string, string])[] = [
  [LEGACY_RUNTIME_METADATA_FILE, PRIMARY_RUNTIME_METADATA_FILE],
  ['orca-profile-index.json', 'agent-loft-profile-index.json'],
  ['orca-e2ee-keypair.json', 'agent-loft-e2ee-keypair.json'],
  ['orca-stats.json', 'agent-loft-stats.json'],
  ['orca-usage-readings.json', 'agent-loft-usage-readings.json'],
  ['orca-usage-worktree-history.json', 'agent-loft-usage-worktree-history.json'],
  ['orca-claude-usage.json', 'agent-loft-claude-usage.json'],
  ['orca-codex-usage.json', 'agent-loft-codex-usage.json'],
  ['orca-opencode-usage.json', 'agent-loft-opencode-usage.json'],
  ['orca-devices.json', 'agent-loft-devices.json'],
  ['orca-ephemeral-vm-runtimes.json', 'agent-loft-ephemeral-vm-runtimes.json'],
  [
    'orca-ephemeral-vm-runtimes-write-ahead.json',
    'agent-loft-ephemeral-vm-runtimes-write-ahead.json'
  ]
]

// The same for every profiles/<id> folder.
export const PROFILE_FOLDER_RENAMES: readonly (readonly [string, string])[] = [
  ['orca-secret-protection.json', 'agent-loft-secret-protection.json'],
  ['orca-worktree-removals.json', 'agent-loft-worktree-removals.json'],
  ['orca-workspace-cleanup-runs.json', 'agent-loft-workspace-cleanup-runs.json'],
  ['orca-workspace-cleanup-progress.json', 'agent-loft-workspace-cleanup-progress.json'],
  ['orca-github-cache.db', 'agent-loft-github-cache.db']
]

const SQLITE_COMPANIONS = ['-wal', '-shm', '-journal']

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

/** Moves one old file to its new name; when both exist, the newer copy wins and the other goes. */
export function renameLegacyFile(dir: string, legacy: string, current: string): void {
  const from = join(dir, legacy)
  const to = join(dir, current)
  const legacyMtime = mtimeOrNull(from)
  if (legacyMtime === null) {
    return
  }
  const currentMtime = mtimeOrNull(to)
  const keepLegacy = currentMtime === null || legacyMtime > currentMtime
  // A database moves with its journal files so SQLite never pairs a file with another's WAL.
  const suffixes = legacy.endsWith('.db') ? ['', ...SQLITE_COMPANIONS] : ['']
  for (const suffix of suffixes) {
    if (keepLegacy && suffix) {
      moveOrDrop(to + suffix, null)
    }
    if (mtimeOrNull(from + suffix) !== null) {
      moveOrDrop(from + suffix, keepLegacy ? to + suffix : null)
    }
  }
}

/** Run before the profile's files are read, while this process holds the profile lock. */
export function migrateLegacyProfileFileNames(userDataPath: string): void {
  for (const [legacy, current] of PROFILE_ROOT_RENAMES) {
    renameLegacyFile(userDataPath, legacy, current)
  }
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
    for (const [legacy, current] of PROFILE_FOLDER_RENAMES) {
      renameLegacyFile(dir, legacy, current)
    }
  }
}

/** Folders Agent Loft <=1.7.0 made in the home folder; a folder already at the new name is kept. */
export function migrateLegacyHomeFolderNames(homeDirectory: string): void {
  const agents = join(homeDirectory, '.agents')
  const from = join(agents, LEGACY_WRITTEN_DIGESTS_FOLDER)
  const to = join(agents, WRITTEN_DIGESTS_FOLDER)
  try {
    if (lstatSync(from).isDirectory() && !existsSync(to)) {
      renameSync(from, to)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[profile-files] Could not move ${from}:`, error)
    }
  }
}
