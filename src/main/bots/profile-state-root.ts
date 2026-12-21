// Shared profile state root: standard setups share `~/.orca`, isolated profiles stay under `<userData>`.
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { getAppEnvironment, hasAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { normalizeRuntimePathForComparison } from '../../shared/file-access/cross-platform-path'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'
import {
  LEGACY_DOT_DIR,
  LEGACY_MACHINE_DIR_PATTERN,
  LEGACY_PRODUCT_NAME
} from '../../shared/legacy/orca-persisted-names'
import { LOFT_DOT_DIR, LOFT_MACHINE_DIR_PATTERN } from '../../shared/loft-persisted-names'

export type ProfileStatePaths = {
  userData: string
  appData: string
  home: string
  xdgDataHome?: string
}

// A shared-home SSH server's per-machine data root, `~/.orca-<machine key prefix>`.
const MACHINE_DATA_ROOT = LEGACY_MACHINE_DIR_PATTERN

function defaultAppDataPath(home: string): string {
  if (process.platform === 'darwin') {
    return join(home, 'Library', 'Application Support')
  }
  if (process.platform === 'win32') {
    return process.env.APPDATA || join(home, 'AppData', 'Roaming')
  }
  return process.env.XDG_CONFIG_HOME || join(home, '.config')
}

function resolveProfileStatePaths(userDataPath?: string): ProfileStatePaths {
  const home = homedir()
  const hasEnv = hasAppEnvironment()
  const userData =
    userDataPath ?? (hasEnv ? getCanonicalUserDataPath() : join(home, LEGACY_DOT_DIR))
  const appData = hasEnv ? getAppEnvironment().getPath('appData') : defaultAppDataPath(home)
  return {
    userData,
    appData,
    home,
    xdgDataHome: process.env.XDG_DATA_HOME || undefined
  }
}

/** `~/.orca` for every profile a real setup runs on (desktop, shared dev, loftd's defaults,
 *  shared-home servers), `<userData>` for any other data folder so isolated runs stay self-contained. */
export function profileStateRoot(paths: ProfileStatePaths = resolveProfileStatePaths()): string {
  // Case-folded: app.setName can recase a default profile's path on case-insensitive disks.
  const comparable = (path: string) => normalizeRuntimePathForComparison(path).toLowerCase()
  const userData = comparable(paths.userData)
  const standardProfiles = [
    join(paths.appData, 'orca'),
    join(paths.appData, 'orca-dev'),
    join(paths.home, LEGACY_DOT_DIR),
    ...(paths.xdgDataHome ? [join(paths.xdgDataHome, LEGACY_PRODUCT_NAME)] : [])
  ].map(comparable)
  const inHome = comparable(dirname(paths.userData)) === comparable(paths.home)
  // A 1.8.0 host server's data roots share `~/.agent-loft`, where its 1.7.x profile state moved.
  if (
    userData === comparable(join(paths.home, LOFT_DOT_DIR)) ||
    (inHome && LOFT_MACHINE_DIR_PATTERN.test(basename(userData)))
  ) {
    return join(paths.home, LOFT_DOT_DIR)
  }
  const machineDataRoot = inHome && MACHINE_DATA_ROOT.test(basename(userData))
  return standardProfiles.includes(userData) || machineDataRoot
    ? join(paths.home, LEGACY_DOT_DIR)
    : paths.userData
}

/** Connector state folder: `~/.orca/<connector>` on standard profiles, `<userData>/<connector>` otherwise. */
export function connectorStateFolder(
  connector: string,
  userDataPath?: string,
  paths?: Omit<ProfileStatePaths, 'userData'>
): string {
  const resolved = paths
    ? { ...paths, userData: userDataPath ?? join(paths.home, LEGACY_DOT_DIR) }
    : resolveProfileStatePaths(userDataPath)
  return join(profileStateRoot(resolved), connector)
}
