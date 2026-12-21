// A host server's data root moves from `~/.orca[-<key>]` to `~/.agent-loft[-<key>]` the first time a
// 1.8.0 server starts on the new path. A split would leave two servers' worth of state, so any
// failure stops startup instead of serving from a half-moved root.
import {
  lstatSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
  type Stats
} from 'node:fs'
import { basename, dirname, join } from 'node:path'
import {
  LEGACY_DAEMON_LOCK_FILE,
  LEGACY_DAEMON_STATE_MUTATION_LOCK_FILE,
  LEGACY_DAEMON_STATE_SOCKET_FILE
} from '../../shared/legacy/orca-persisted-names'
import {
  LOFT_DOT_DIR,
  LOFT_HOST_INSTALL_NAMES,
  LOFT_MOVED_FROM_LEGACY_DIR
} from '../../shared/loft-persisted-names'
import { PRODUCT_VERSION } from '../../shared/loft-build'
import { hostFolderMovedNotice } from './host-folder-moved-notice'
import { legacyServerDataRoot } from './server-data-root-names'
import {
  legacyInstallRecordState,
  legacyInstallRootFor,
  retireLegacyInstallRoot,
  retireLegacyWslDotDir
} from './server-install-root-retire'
import {
  findLiveLegacyHolder,
  findLiveDaemonInDataRoot,
  type LegacyHolderHooks
} from './legacy-holders'
import { liveProfileStateParticipant } from './legacy-profile-state-participant'
import { moveLegacyDatabase, moveLegacyPath, type MoveLog } from './legacy-moves'
import { acquireMigrationLock } from './migration-lock'
import { MigrationBlockingError } from './migration-blocking-error'
import {
  MIGRATION_RECORD_FILE,
  runLegacyMigrations,
  type MigrationStep,
  type MigrationStepContext
} from './migration-runner'

/** Locks and sockets of servers proven gone; a 1.8.0 server makes its own. */
const STALE_ENTRIES: readonly string[] = [
  LEGACY_DAEMON_LOCK_FILE,
  'agent-loft-daemon.lock',
  LEGACY_DAEMON_STATE_MUTATION_LOCK_FILE,
  LEGACY_DAEMON_STATE_SOCKET_FILE,
  'agent-loft-migrations.lock'
]
const NOTICE_STAGE_SUFFIX = '.moved-notice'

export type ServerDataRootContext = MigrationStepContext & {
  legacyRoot: string
  holders?: LegacyHolderHooks
}

function lstatOrNull(path: string): Stats | null {
  try {
    return lstatSync(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
}

const isRealDirectory = (path: string): boolean => {
  const stats = lstatOrNull(path)
  return stats !== null && stats.isDirectory() && !stats.isSymbolicLink()
}

/** Replace an emptied folder with a notice file; a staged notice lets a crash in between finish later. */
export function replaceFolderWithNotice(folder: string, movedTo: string): void {
  const staged = folder + NOTICE_STAGE_SUFFIX
  writeFileSync(staged, hostFolderMovedNotice(movedTo), { mode: 0o644 })
  if (isRealDirectory(folder)) {
    rmdirSync(folder)
  }
  renameSync(staged, folder)
}

function finishStagedNotice(folder: string): void {
  if (!lstatOrNull(folder) && lstatOrNull(folder + NOTICE_STAGE_SUFFIX)) {
    renameSync(folder + NOTICE_STAGE_SUFFIX, folder)
  }
}

/** The runner rewrites its record after this step, so the old root's record is merged once it returns. */
const CARRIED_RECORD = `${MIGRATION_RECORD_FILE}.from-1.7`

function mergeCarriedMigrationRecord(root: string): void {
  const carried = join(root, CARRIED_RECORD)
  const read = (path: string): Record<string, unknown> => {
    try {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as { steps?: Record<string, unknown> }
      return parsed.steps && typeof parsed.steps === 'object' ? parsed.steps : {}
    } catch {
      return {}
    }
  }
  if (!lstatOrNull(carried)) {
    return
  }
  const target = join(root, MIGRATION_RECORD_FILE)
  const steps = { ...read(carried), ...read(target) }
  const staged = `${target}.${process.pid}.tmp`
  writeFileSync(staged, `${JSON.stringify({ version: 1, steps }, null, 2)}\n`, { mode: 0o600 })
  renameSync(staged, target)
  rmSync(carried, { force: true })
}

/** The runner rewrites the record under this lock too, so carrying and the notice never race it. */
function settleUnderMigrationLock(dataRoot: string, legacyRoot: string): void {
  const lock = acquireMigrationLock(dataRoot)
  if (!lock) {
    // Another start holds the root; whichever finishes the move settles these.
    return
  }
  try {
    finishStagedNotice(legacyRoot)
    mergeCarriedMigrationRecord(dataRoot)
  } finally {
    lock.release()
  }
}

const SQLITE_COMPANION = /^(.*\.db)-(?:wal|shm|journal)$/u

/**
 * Move `fromDir`'s entries into `toDir`, merging folders. An entry both roots hold keeps its 1.7.x
 * copy under `archiveDir`; a database always travels with its -wal/-shm/-journal files.
 */
function moveTree(fromDir: string, toDir: string, archiveDir: string, log: MoveLog): void {
  const entries = readdirSync(fromDir)
  for (const entry of entries) {
    const from = join(fromDir, entry)
    const to = join(toDir, entry)
    const archived = join(archiveDir, entry)
    const companionOf = SQLITE_COMPANION.exec(entry)?.[1]
    if (companionOf && entries.includes(companionOf)) {
      continue
    }
    const stats = lstatOrNull(from)
    if (!stats) {
      continue
    }
    if (isRealDirectory(from) && isRealDirectory(to)) {
      moveTree(from, to, archived, log)
      rmdirSync(from)
      continue
    }
    if (entry.endsWith('.db') && stats.isFile()) {
      if (moveLegacyDatabase(from, to, { log }) === 'kept-both') {
        moveLegacyDatabase(from, archived, { log })
        log(`kept the 1.7.x ${from} in ${archiveDir}`)
      }
      continue
    }
    // A journal whose database is not beside it must not meet a database of the same name.
    const target = companionOf && lstatOrNull(join(toDir, companionOf)) ? archived : to
    if (moveLegacyPath(from, target, { log }) === 'kept-both') {
      moveLegacyPath(from, archived, { log })
      log(`kept the 1.7.x ${from} in ${archiveDir}`)
    }
  }
}

function moveDataRoot(context: ServerDataRootContext): void {
  const { legacyRoot, root } = context
  for (const entry of STALE_ENTRIES) {
    rmSync(join(legacyRoot, entry), { force: true })
  }
  const archive = join(root, LOFT_MOVED_FROM_LEGACY_DIR, String(Date.now()))
  if (lstatOrNull(join(legacyRoot, MIGRATION_RECORD_FILE))) {
    renameSync(join(legacyRoot, MIGRATION_RECORD_FILE), join(root, CARRIED_RECORD))
  }
  // Both names held data: the 1.7.x copy stays beside it rather than in the folder being retired.
  moveTree(legacyRoot, root, archive, context.log)
  replaceFolderWithNotice(legacyRoot, root)
}

export const SERVER_DATA_ROOT_STEP: MigrationStep<ServerDataRootContext> = {
  id: '1.8.0/server-data-root',
  run(context) {
    finishStagedNotice(context.legacyRoot)
    if (!isRealDirectory(context.legacyRoot)) {
      return { status: 'done' }
    }
    const holder =
      findLiveLegacyHolder(context.legacyRoot, { ...context.holders, anyGeneration: true }) ??
      findLiveDaemonInDataRoot(context.legacyRoot, context.holders)
    if (holder) {
      throw new MigrationBlockingError(
        `Agent Loft (pid ${holder.pid}, ${holder.role}) still uses ${context.legacyRoot}, so its data ` +
          `was not moved to ${context.root}.`
      )
    }
    // On a shared home, other machines' 1.7.x servers keep their profile state here.
    const participant = liveProfileStateParticipant(context.legacyRoot)
    if (participant) {
      throw new MigrationBlockingError(
        `A server on another computer or process still uses ${context.legacyRoot}, so its data was ` +
          `not moved to ${context.root}: ${participant}`
      )
    }
    try {
      moveDataRoot(context)
    } catch (error) {
      throw new MigrationBlockingError(
        `moving ${context.legacyRoot} to ${context.root} stopped part way: ${String(error)}`
      )
    }
    return { status: 'done' }
  }
}

/** Host servers only: a desktop's own profile has no 1.7.x host folders, and may have no slot. */
export function settleLegacyHostFolders(dataRoot: string, slotDir: () => string): void {
  if (!legacyServerDataRoot(dataRoot)) {
    return
  }
  const slot = slotDir()
  moveLegacyServerDataRoot(dataRoot, slot)
  if (basename(dataRoot) !== LOFT_DOT_DIR) {
    // A machine root's 1.7.x profile state (sealing key, credentials) is the login home's.
    throwWhileLegacyInstallLive(legacyInstallRootFor(slot), dataRoot)
    const home = dirname(dataRoot)
    moveLegacyServerDataRoot(
      join(home, LOFT_DOT_DIR),
      join(home, LOFT_HOST_INSTALL_NAMES.remoteDir, basename(slot))
    )
  }
  retireLegacyInstallRoot(slot)
}

function throwWhileLegacyInstallLive(legacyInstall: string | null, dataRoot: string): void {
  if (legacyInstall && legacyInstallRecordState(legacyInstall) === 'live') {
    throw new Error(
      `An Agent Loft 1.7 server install is still active in ${legacyInstall}, so its data was not ` +
        `moved to ${dataRoot}. Update every computer that uses this host to Agent Loft ${PRODUCT_VERSION}.`
    )
  }
}

/**
 * Run before the instance lock is taken: the lock lives in the data root being moved. Throws
 * whenever the server would otherwise start on a root whose 1.7.x data is still elsewhere.
 * `slotDir` is this server's slot: a 1.7.x record still live beside it means no 1.8.0 commit yet.
 */
export function moveLegacyServerDataRoot(
  dataRoot: string,
  slotDir: string | null,
  holders?: LegacyHolderHooks
): void {
  const legacyRoot = legacyServerDataRoot(dataRoot)
  if (!legacyRoot) {
    return
  }
  if (basename(dataRoot) === LOFT_DOT_DIR) {
    retireLegacyWslDotDir(dirname(dataRoot))
  }
  // A crash between removing the emptied folder and placing its notice leaves only the staged notice.
  settleUnderMigrationLock(dataRoot, legacyRoot)
  if (lstatOrNull(legacyRoot)?.isSymbolicLink()) {
    throw new Error(
      `${legacyRoot} is a symbolic link, so its 1.7.x data was not moved to ${dataRoot}. Replace ` +
        'the link with the folder it points to, then start again.'
    )
  }
  if (!isRealDirectory(legacyRoot)) {
    return
  }
  throwWhileLegacyInstallLive(slotDir === null ? null : legacyInstallRootFor(slotDir), dataRoot)
  const outcome = runLegacyMigrations<ServerDataRootContext>({
    root: dataRoot,
    appVersion: PRODUCT_VERSION,
    steps: [SERVER_DATA_ROOT_STEP],
    context: { legacyRoot, holders },
    caller: 'loftd'
  })
  settleUnderMigrationLock(dataRoot, legacyRoot)
  if (outcome.blocking) {
    throw new Error(`${outcome.blocking.error.split('\n')[0]} Details: ${outcome.blocking.logPath}`)
  }
  if (isRealDirectory(legacyRoot)) {
    throw new Error(
      `${legacyRoot} still holds this server's 1.7.x data and could not be moved to ${dataRoot} ` +
        'yet. Try again in a moment.'
    )
  }
}
