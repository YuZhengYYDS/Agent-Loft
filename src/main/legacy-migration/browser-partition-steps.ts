import { lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  LEGACY_PARTITION_FOLDER_PREFIX,
  LEGACY_PARTITION_PATTERN
} from '../../shared/legacy/orca-persisted-names'
import {
  currentPartitionName,
  partitionFolderName,
  PLUGIN_PARTITION_PREFIX,
  hasLegacyPartitionName,
  renamePartitionsInJson
} from '../../shared/browser/loft-partition-names'
import { durableWriteTempPath, writeFileDurableSync } from '../filesystem/durable-file-write'
import { moveLegacyPath } from './legacy-moves'
import type { MigrationStep, MigrationStepResult } from './migration-runner'
import {
  legacyHolderDeferral,
  profileDataFolders,
  type ProfileMigrationContext
} from './profile-file-steps'

// 1.7.x named Electron partitions `persist:orca-<rest>`; 1.8.0 names them `persist:loft-<rest>` with
// the same <rest>, so logins survive. Metadata is rewritten before folders move: the route binding
// store refuses a partition folder that no binding names.

const PERSIST = 'persist:'
const MAX_JSON_BYTES = 32 * 1024 * 1024
/** Folders below the profile root whose JSON files can name partitions. */
const BROWSER_METADATA_FOLDERS = ['browser-extensions'] as const
const ROUTE_SNAPSHOT_FOLDER = join('browser-session-cookies', 'route-partitions')
/** Plugin storage lived under the old frame origin; the frame clears it before reopening. */
const PENDING_CLEAR = '.pending-clear'

function isLegacyPartition(value: string): boolean {
  return LEGACY_PARTITION_PATTERN.test(value)
}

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
  // Cheap skip for the many files that never name a partition.
  if (!text.includes(`${PERSIST}${LEGACY_PARTITION_FOLDER_PREFIX}`)) {
    return
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    log(`left ${path}: not JSON`)
    return
  }
  if (!hasLegacyPartitionName(parsed)) {
    return
  }
  const mode = lstatSync(path).mode & 0o777
  writeFileDurableSync(
    durableWriteTempPath(path),
    path,
    `${JSON.stringify(renamePartitionsInJson(parsed), null, 2)}\n`,
    mode
  )
  log(`renamed partitions in ${path}`)
}

function jsonFilesIn(dir: string, recursive: boolean): string[] {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return []
  }
  const files: string[] = []
  for (const entry of entries) {
    const path = join(dir, entry)
    let stats
    try {
      stats = lstatSync(path)
    } catch {
      continue
    }
    if (stats.isFile() && entry.endsWith('.json')) {
      files.push(path)
    } else if (recursive && stats.isDirectory()) {
      files.push(...jsonFilesIn(path, true))
    }
  }
  return files
}

/** `orca-<rest>` folder or file stem to `loft-<rest>`, when it names a 1.7.x partition. */
function currentFolderName(name: string): string | null {
  const partition = `${PERSIST}${name}`
  return isLegacyPartition(partition) ? partitionFolderName(currentPartitionName(partition)) : null
}

function movePartitionFolders(root: string, log: (message: string) => void): unknown[] {
  const failures: unknown[] = []
  const partitions = join(root, 'Partitions')
  let entries: string[] = []
  try {
    entries = readdirSync(partitions)
  } catch {
    return failures
  }
  for (const entry of entries) {
    const marker = entry.endsWith(PENDING_CLEAR)
    const name = currentFolderName(marker ? entry.slice(0, -PENDING_CLEAR.length) : entry)
    if (!name) {
      continue
    }
    const to = join(partitions, marker ? `${name}${PENDING_CLEAR}` : name)
    try {
      if (!marker && `${PERSIST}${name}`.startsWith(PLUGIN_PARTITION_PREFIX)) {
        // Before the move: a crash after it must still find the marker beside the new folder.
        writeFileSync(join(partitions, `${name}${PENDING_CLEAR}`), '1', 'utf8')
      }
      moveLegacyPath(join(partitions, entry), to, { log })
    } catch (error) {
      failures.push(error)
      log(`could not move ${join(partitions, entry)}: ${String(error)}`)
    }
  }
  return failures
}

function moveRouteSnapshots(root: string, log: (message: string) => void): unknown[] {
  const failures: unknown[] = []
  const dir = join(root, ROUTE_SNAPSHOT_FOLDER)
  for (const path of jsonFilesIn(dir, false)) {
    const entry = path.slice(dir.length + 1)
    const name = currentFolderName(entry.slice(0, -'.json'.length))
    if (!name) {
      continue
    }
    try {
      moveLegacyPath(path, join(dir, `${name}.json`), { log })
    } catch (error) {
      failures.push(error)
      log(`could not move ${path}: ${String(error)}`)
    }
  }
  return failures
}

function migrateBrowserPartitions(context: ProfileMigrationContext): MigrationStepResult {
  const deferral = legacyHolderDeferral(context)
  if (deferral) {
    return deferral
  }
  const failures: unknown[] = []
  for (const dir of profileDataFolders(context.root)) {
    const files = [
      ...jsonFilesIn(dir, false),
      ...BROWSER_METADATA_FOLDERS.flatMap((folder) => jsonFilesIn(join(dir, folder), true))
    ]
    for (const file of files) {
      try {
        rewriteJsonFile(file, context.log)
      } catch (error) {
        failures.push(error)
        context.log(`could not rewrite ${file}: ${String(error)}`)
      }
    }
  }
  // Folders move only once every file that names them names the new folder.
  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `${failures.length} browser metadata files were not rewritten`
    )
  }
  failures.push(...moveRouteSnapshots(context.root, context.log))
  failures.push(...movePartitionFolders(context.root, context.log))
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} browser partitions were not moved`)
  }
  return { status: 'done' }
}

export const BROWSER_PARTITION_STEP: MigrationStep<ProfileMigrationContext> = {
  id: '1.8.0/browser-partitions',
  run: migrateBrowserPartitions
}
