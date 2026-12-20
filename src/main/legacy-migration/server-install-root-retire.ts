// Once a 1.8.0 desktop has taken a host's 1.7.x install over (its record retired, its fence free), the
// old install root moves into the new one and a notice file takes its place, so a 1.7.x desktop's
// `mkdir -p` and upload fail before they change anything.
import { lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import {
  LEGACY_ACTIVATION_TRANSACTION_DIR,
  LEGACY_DAEMON_ACTIVE_FILE,
  LEGACY_REMOTE_DIR,
  LEGACY_WSL_DOT_DIR
} from '../../shared/legacy/orca-persisted-names'
import {
  LOFT_HOST_INSTALL_NAMES,
  LOFT_MOVED_FROM_LEGACY_DIR,
  LOFT_RETIRED_LEGACY_RECORD_MARK,
  LOFT_WSL_DOT_DIR
} from '../../shared/loft-persisted-names'
import { hostFolderMovedNotice } from './host-folder-moved-notice'

const STAGE_SUFFIX = '.moved-notice'
const MACHINE_HOMES_DIR = 'hosts'

function exists(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

/**
 * The 1.7.x install root with the same placement as the 1.8.0 one holding `slotDir`, or null when
 * `slotDir` is not a managed host slot. Login home: `~/.orca-remote`; machine home:
 * `~/.orca-remote/hosts/<key>/.orca-remote`.
 */
export function legacyInstallRootFor(slotDir: string): string | null {
  const installRoot = dirname(slotDir)
  if (basename(installRoot) !== LOFT_HOST_INSTALL_NAMES.remoteDir) {
    return null
  }
  const home = dirname(installRoot)
  const homes = dirname(home)
  if (
    basename(homes) === MACHINE_HOMES_DIR &&
    basename(dirname(homes)) === LOFT_HOST_INSTALL_NAMES.remoteDir
  ) {
    const loginHome = dirname(dirname(homes))
    return join(loginHome, LEGACY_REMOTE_DIR, MACHINE_HOMES_DIR, basename(home), LEGACY_REMOTE_DIR)
  }
  return join(home, LEGACY_REMOTE_DIR)
}

/** `live` while a 1.7.x desktop's record still names an install there: no 1.8.0 commit replaced it. */
export function legacyInstallRecordState(legacyRoot: string): 'live' | 'retired' | 'absent' {
  let text: string
  try {
    text = readFileSync(join(legacyRoot, LEGACY_DAEMON_ACTIVE_FILE), 'utf8')
  } catch {
    return 'absent'
  }
  try {
    const parsed = JSON.parse(text) as { schemaVersion?: unknown }
    return parsed.schemaVersion === LOFT_RETIRED_LEGACY_RECORD_MARK ? 'retired' : 'live'
  } catch {
    // A torn or foreign record is not proof that the takeover committed.
    return 'live'
  }
}

/** Moves `folder` to `archive` and leaves a notice file in its place; a crash in between finishes next time. */
function archiveFolderBehindNotice(folder: string, archive: string, movedTo: string): void {
  const staged = folder + STAGE_SUFFIX
  mkdirSync(dirname(archive), { recursive: true, mode: 0o700 })
  writeFileSync(staged, hostFolderMovedNotice(movedTo), { mode: 0o644 })
  renameSync(folder, archive)
  renameSync(staged, folder)
}

/**
 * A WSL guest's 1.7.x relay folder only holds what relays rewrite on launch, so it moves aside whole.
 * Best effort: a relay a 1.7.x desktop still runs on this machine loses its folder (accepted).
 */
export function retireLegacyWslDotDir(home: string, now = Date.now()): void {
  const legacy = join(home, LEGACY_WSL_DOT_DIR)
  try {
    if (!exists(legacy) && exists(legacy + STAGE_SUFFIX)) {
      renameSync(legacy + STAGE_SUFFIX, legacy)
      return
    }
    const stats = lstatSync(legacy)
    if (!stats.isDirectory() || stats.isSymbolicLink()) {
      return
    }
    const loft = join(home, LOFT_WSL_DOT_DIR)
    archiveFolderBehindNotice(legacy, join(loft, LOFT_MOVED_FROM_LEGACY_DIR, String(now)), loft)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[legacy-migration] could not retire ${legacy}: ${String(error)}`)
    }
  }
}

/** `slotDir` is the running server's own slot; only a managed slot in the 1.8.0 install root acts. */
export function retireLegacyInstallRoot(slotDir: string, now = Date.now()): 'retired' | 'kept' {
  const legacy = legacyInstallRootFor(slotDir)
  if (!legacy) {
    return 'kept'
  }
  const installRoot = dirname(slotDir)
  const staged = legacy + STAGE_SUFFIX
  try {
    if (!exists(legacy) && exists(staged)) {
      renameSync(staged, legacy)
      return 'retired'
    }
    const stats = lstatSync(legacy)
    // A 1.7.x desktop or an unsettled takeover may still hold its fence; other machines' homes stay.
    if (
      !stats.isDirectory() ||
      stats.isSymbolicLink() ||
      legacyInstallRecordState(legacy) !== 'retired' ||
      exists(join(legacy, LEGACY_ACTIVATION_TRANSACTION_DIR)) ||
      exists(join(legacy, MACHINE_HOMES_DIR))
    ) {
      return 'kept'
    }
    archiveFolderBehindNotice(
      legacy,
      join(installRoot, LOFT_MOVED_FROM_LEGACY_DIR, `install-root-${now}`),
      installRoot
    )
    return 'retired'
  } catch (error) {
    // Best effort: the retired record already stops 1.7.x before it uploads.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[legacy-migration] could not retire ${legacy}: ${String(error)}`)
    }
    return 'kept'
  }
}
