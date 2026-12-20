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
  LEGACY_DAEMON_STATE_SOCKET_FILE,
  LEGACY_DOT_DIR,
  LEGACY_MACHINE_DIR_PREFIX
} from '../../shared/legacy/orca-persisted-names'
import {
  LOFT_DOT_DIR,
  LOFT_HOST_INSTALL_NAMES,
  LOFT_MACHINE_DIR_PATTERN,
  LOFT_MACHINE_DIR_PREFIX,
  LOFT_MOVED_FROM_LEGACY_DIR
} from '../../shared/loft-persisted-names'
import { PRODUCT_VERSION } from '../../shared/loft-build'
import { hostFolderMovedNotice } from './host-folder-moved-notice'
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
import { moveLegacyPath } from './legacy-moves'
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

/** The 1.7.x data root a 1.8.0 one replaces, or null when `dataRoot` is not a host server's default. */
export function legacyServerDataRoot(dataRoot: string): string | null {
  const name = basename(dataRoot)
  if (name === LOFT_DOT_DIR) {
    return join(dirname(dataRoot), LEGACY_DOT_DIR)
  }
  return LOFT_MACHINE_DIR_PATTERN.test(name)
    ? join(
        dirname(dataRoot),
        LEGACY_MACHINE_DIR_PREFIX + name.slice(LOFT_MACHINE_DIR_PREFIX.length)
      )
    : null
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
  writeFileSync(target, `${JSON.stringify({ version: 1, steps }, null, 2)}\n`, { mode: 0o600 })
  rmSync(carried, { force: true })
}

function moveDataRoot(context: ServerDataRootContext): void {
  const { legacyRoot, root } = context
  for (const entry of STALE_ENTRIES) {
    rmSync(join(legacyRoot, entry), { force: true })
  }
  const archive = join(root, LOFT_MOVED_FROM_LEGACY_DIR, String(Date.now()))
  for (const entry of readdirSync(legacyRoot)) {
    const from = join(legacyRoot, entry)
    if (entry === MIGRATION_RECORD_FILE) {
      renameSync(from, join(root, CARRIED_RECORD))
      continue
    }
    if (moveLegacyPath(from, join(root, entry), { log: context.log }) === 'kept-both') {
      // Both names held data: keep the 1.7.x copy beside it rather than in the folder being retired.
      moveLegacyPath(from, join(archive, entry), { log: context.log })
      context.log(`kept the 1.7.x ${entry} in ${archive}`)
    }
  }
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
  finishStagedNotice(legacyRoot)
  mergeCarriedMigrationRecord(dataRoot)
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
  finishStagedNotice(legacyRoot)
  mergeCarriedMigrationRecord(dataRoot)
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
