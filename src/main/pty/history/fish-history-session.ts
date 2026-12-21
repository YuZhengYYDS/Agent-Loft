import { existsSync, lstatSync, renameSync, rmSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { LEGACY_FISH_HISTORY_SESSION_PREFIX } from '../../../shared/legacy/orca-persisted-names'

// Fish ignores HISTFILE; isolate with fish_history names in its own data directory.
// Redirecting XDG_DATA_HOME would also move every other tool’s data.
const SESSION_PREFIX = 'loft_'
const RELAY_SESSION_PREFIX = 'loft_relay_'
const SAFE_SESSION_NAME = /^(?:loft|orca)_(?:relay_)?[0-9a-f]{1,64}$/
/** Exclude relay names: desktop live-workspace sets do not describe remote clients’ history. */
const LOFT_HISTORY_FILE = /^(?:loft|orca)_([0-9a-f]{1,64})_history$/

export function isSafeFishHistorySession(session: unknown): session is string {
  return typeof session === 'string' && SAFE_SESSION_NAME.test(session)
}

/** Clear inherited Agent Loft session names so nested apps cannot write into the launching workspace’s history. */
export function dropInheritedLoftFishHistory(env: Record<string, string | undefined>): void {
  if (isSafeFishHistorySession(env.fish_history)) {
    delete env.fish_history
  }
}

export function fishHistorySessionName(worktreeHash: string): string {
  return `${SESSION_PREFIX}${worktreeHash}`
}

/** The name a 1.7.x build gave the same worktree's history; stored metadata may still carry it. */
export function legacyFishHistorySessionName(worktreeHash: string): string {
  return `${LEGACY_FISH_HISTORY_SESSION_PREFIX}${worktreeHash}`
}

/** Keeps a worktree's fish history when its session name changes from the 1.7.x one. */
export function adoptLegacyFishHistoryFile(worktreeHash: string, dir: string): void {
  const legacy = join(dir, `${legacyFishHistorySessionName(worktreeHash)}_history`)
  const current = join(dir, `${fishHistorySessionName(worktreeHash)}_history`)
  try {
    if (existsSync(legacy) && !existsSync(current) && lstatSync(legacy).isFile()) {
      renameSync(legacy, current)
    }
  } catch {
    // The old file stays; a fresh history starts under the new name.
  }
}

/** Relay-owned counterpart, namespaced out of the desktop sweep's reach. */
export function relayFishHistorySessionName(worktreeHash: string): string {
  return `${RELAY_SESSION_PREFIX}${worktreeHash}`
}

/** Use the PTY spawn environment; its HOME/XDG_DATA_HOME may differ from Agent Loft’s. */
export function resolveFishHistoryDir(env: NodeJS.ProcessEnv = process.env): string {
  const xdg = env.XDG_DATA_HOME?.trim()
  const dataHome =
    xdg && isAbsolute(xdg) ? xdg : join(env.HOME?.trim() || homedir(), '.local', 'share')
  return join(dataHome, 'fish')
}

function removeHistoryFile(path: string): boolean {
  try {
    if (!lstatSync(path).isFile()) {
      return false
    }
    rmSync(path)
    return true
  } catch {
    return false
  }
}

/** Check both spawn-time and current history directories when their environments differ. */
export function deleteFishHistoryFile(session: string, dirs: Iterable<string>): boolean {
  if (!isSafeFishHistorySession(session)) {
    return false
  }
  let removed = false
  for (const dir of new Set(dirs)) {
    removed = removeHistoryFile(join(dir, `${session}_history`)) || removed
  }
  return removed
}

/** Age guards protect post-snapshot workspaces; an empty live set may mean failed hydration. */
export async function sweepOrphanedFishHistoryFiles(
  liveWorktreeHashes: ReadonlySet<string>,
  dirs: Iterable<string>,
  minAgeMs = 0,
  now = Date.now()
): Promise<number> {
  if (liveWorktreeHashes.size === 0) {
    return 0
  }
  let removed = 0
  for (const dir of new Set(dirs)) {
    let entries: string[]
    try {
      entries = await readdir(dir)
    } catch {
      continue
    }
    for (const entry of entries) {
      const hash = LOFT_HISTORY_FILE.exec(entry)?.[1]
      if (!hash || liveWorktreeHashes.has(hash)) {
        continue
      }
      const path = join(dir, entry)
      // Keep age check and unlink atomic so a reopened worktree cannot write between them.
      if (minAgeMs > 0 && !isOlderThan(path, minAgeMs, now)) {
        continue
      }
      if (removeHistoryFile(path)) {
        removed += 1
      }
    }
  }
  return removed
}

/** Treats an unreadable file as too young: never delete on a failed stat. */
function isOlderThan(path: string, minAgeMs: number, now: number): boolean {
  try {
    return now - lstatSync(path).mtimeMs >= minAgeMs
  } catch {
    return false
  }
}
