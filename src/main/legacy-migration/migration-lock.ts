import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeSync
} from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'

export const MIGRATION_LOCK_FILE = 'agent-loft-migrations.lock'

// Migrations take milliseconds; a lock this old belongs to a process that hung or reused a pid.
const STALE_LOCK_MS = 5 * 60_000
const DEFAULT_WAIT_MS = 20_000
const POLL_MS = 50

export type MigrationLockHooks = {
  pid?: number
  processIsAlive?: (pid: number) => boolean
  now?: () => number
  sleep?: (ms: number) => void
  waitMs?: number
}

export type MigrationLock = { release(): void }

function defaultIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

type Holder = { pid: number; host: string }

function readHolder(path: string): Holder | null {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<Holder>
    return typeof parsed.pid === 'number' && typeof parsed.host === 'string'
      ? { pid: parsed.pid, host: parsed.host }
      : null
  } catch {
    return null
  }
}

/** The inode of an abandoned lock, so only that file is removed and not a newer holder's. */
function abandonedInode(path: string, hooks: MigrationLockHooks, now: number): number | null {
  let stats: { mtimeMs: number; ino: number }
  try {
    stats = statSync(path)
  } catch {
    return null
  }
  const age = now - stats.mtimeMs
  const holder = readHolder(path)
  const abandoned =
    age > STALE_LOCK_MS ||
    // A torn record is a holder that crashed between create and write, or one still writing.
    (!holder && age > 2_000) ||
    // A holder on another machine sharing this folder (NFS) is judged by age only.
    (holder !== null &&
      holder.host === hostname() &&
      !(hooks.processIsAlive ?? defaultIsAlive)(holder.pid))
  return abandoned ? stats.ino : null
}

function removeIfSameInode(path: string, ino: number): void {
  try {
    if (statSync(path).ino === ino) {
      unlinkSync(path)
    }
  } catch {}
}

/** One migrator per folder across the desktop app, the servers, the daemon and the CLI; null after the wait. */
export function acquireMigrationLock(
  dir: string,
  hooks: MigrationLockHooks = {}
): MigrationLock | null {
  const path = join(dir, MIGRATION_LOCK_FILE)
  const now = hooks.now ?? Date.now
  const sleep = hooks.sleep ?? sleepSync
  const deadline = now() + (hooks.waitMs ?? DEFAULT_WAIT_MS)
  mkdirSync(dir, { recursive: true })
  const body = JSON.stringify({ pid: hooks.pid ?? process.pid, host: hostname() })
  for (;;) {
    try {
      const fd = openSync(path, 'wx', 0o600)
      try {
        writeSync(fd, body)
      } finally {
        closeSync(fd)
      }
      let released = false
      return {
        release: () => {
          if (released) {
            return
          }
          released = true
          try {
            unlinkSync(path)
          } catch {}
        }
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
        throw error
      }
    }
    const abandoned = abandonedInode(path, hooks, now())
    if (abandoned !== null) {
      removeIfSameInode(path, abandoned)
      continue
    }
    if (now() >= deadline) {
      return null
    }
    sleep(POLL_MS)
  }
}
