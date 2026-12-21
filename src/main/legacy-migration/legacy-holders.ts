import { readdirSync, readFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { LEGACY_DAEMON_LOCK_FILE } from '../../shared/legacy/orca-persisted-names'
import {
  compareLoftdProcessIdentity,
  type LoftdRecordedIdentity
} from '../loftd/instance-lock/loftd-process-start-time'
import { isProcessAlive } from '../daemon/endpoint/identity/daemon-process-inspection'
import { LOFT_NAMES_GENERATION } from './loft-names-generation'
import { daemonRuntimeDirFor } from '../daemon/endpoint/publication/daemon-runtime-dir'

/** The instance lock name 1.7.1 chose; 1.7.1 holds it next to the legacy one. */
const INSTANCE_LOCK_FILE = 'agent-loft-daemon.lock'

export type LegacyHolder = { pid: number; lock: string; role: string }

export type LegacyHolderHooks = {
  processIsAlive?: (pid: number) => boolean
  identity?: (
    pid: number,
    recorded: LoftdRecordedIdentity
  ) => 'matches' | 'differs' | 'unknown' | 'unproven'
  selfPid?: number
  /** Count holders of any build, not only 1.7.x: the CLI never migrates a profile someone owns. */
  anyGeneration?: boolean
}

type LockFields = LoftdRecordedIdentity & {
  pid: number
  host?: string
  role?: string
  names?: string
}

function readLock(path: string): LockFields | null {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<LockFields>
    if (typeof parsed.pid !== 'number' || !Number.isSafeInteger(parsed.pid) || parsed.pid <= 0) {
      return null
    }
    return {
      pid: parsed.pid,
      startedAtMs: typeof parsed.startedAtMs === 'number' ? parsed.startedAtMs : null,
      linuxStartTicks: parsed.linuxStartTicks,
      bootId: parsed.bootId,
      host: parsed.host,
      role: parsed.role,
      names: parsed.names
    }
  } catch {
    return null
  }
}

/**
 * A live Agent Loft <=1.7.x process (desktop, serve or a host server) that owns `dataRoot`. Its
 * instance lock lacks the 1.8.0 marker. Holders on another machine count as live: they cannot be judged.
 */
export function findLiveLegacyHolder(
  dataRoot: string,
  hooks: LegacyHolderHooks = {}
): LegacyHolder | null {
  const isAlive = hooks.processIsAlive ?? isProcessAlive
  const identity = hooks.identity ?? ((pid, recorded) => compareLoftdProcessIdentity(pid, recorded))
  const self = hooks.selfPid ?? process.pid
  for (const lock of [LEGACY_DAEMON_LOCK_FILE, INSTANCE_LOCK_FILE]) {
    const record = readLock(join(dataRoot, lock))
    if (!record || (!hooks.anyGeneration && record.names === LOFT_NAMES_GENERATION)) {
      continue
    }
    const holder = { pid: record.pid, lock, role: record.role ?? 'orcad' }
    if (record.host && record.host !== hostname()) {
      return holder
    }
    if (record.pid !== self && isAlive(record.pid) && identity(record.pid, record) !== 'differs') {
      return holder
    }
  }
  return null
}

/** A live terminal daemon (any build) recorded in `<dataRoot>/daemon`: its sessions keep that root's paths open. */
export function findLiveDaemonInDataRoot(
  dataRoot: string,
  hooks: LegacyHolderHooks = {}
): LegacyHolder | null {
  const isAlive = hooks.processIsAlive ?? isProcessAlive
  const identity = hooks.identity ?? ((pid, recorded) => compareLoftdProcessIdentity(pid, recorded))
  const runtimeDirs = [daemonRuntimeDirFor(dataRoot), join(daemonRuntimeDirFor(dataRoot), 'relay')]
  for (const dir of runtimeDirs) {
    let entries: string[]
    try {
      entries = readdirSync(dir)
    } catch {
      continue
    }
    for (const entry of entries.filter((name) => /^daemon-v\d+\.pid$/u.test(name))) {
      const record = readLock(join(dir, entry))
      if (record && isAlive(record.pid) && identity(record.pid, record) !== 'differs') {
        return { pid: record.pid, lock: join(dir, entry), role: 'terminal daemon' }
      }
    }
  }
  return null
}
