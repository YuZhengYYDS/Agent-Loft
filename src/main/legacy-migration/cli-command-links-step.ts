import {
  accessSync,
  constants,
  existsSync,
  lstatSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync
} from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { ensureAppImageStableLauncher } from '../cli/appimage/appimage-stable-launcher'
import { LOFT_CLI_COMMAND_NAME } from '../../shared/cli/orca-cli-command-name'
import {
  LEGACY_BARE_DISPATCHER_MARKER,
  LEGACY_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
} from '../../shared/legacy/orca-persisted-names'
import type { HomeMigrationContext } from './home-folder-steps'
import type { MigrationStepResult } from './migration-runner'

export const CLI_COMMAND_LINKS_STEP_ID = '1.8.0/cli-command-links'

const LEGACY_COMMAND_NAMES: readonly string[] = [LEGACY_CLI_COMMAND, LEGACY_IDE_CLI_COMMAND]
// Agent Loft's own homes: its app bundle and install folders, never an upstream Orca install.
const AGENT_LOFT_PATH_SEGMENT =
  /(^|[\\/])(Agent Loft[^\\/]*\.app|Agent Loft[^\\/]*|\.agent-loft|agent-loft)([\\/]|$)|[\\/]orca[\\/]appimage([\\/]|$)/i
// The deb/rpm install root, case-sensitive: /opt/orca is the chemistry program's.
const OPT_INSTALL_SEGMENT = /(^|[\\/])opt[\\/](Orca|orca-ide)[\\/]resources([\\/]|$)/

/** Whether a link named `name` pointing at `target` is a launcher alias Agent Loft 1.7.x registered. */
export function isAgentLoftLegacyLauncherTarget(target: string, name: string): boolean {
  const base = target.split(/[\\/]/).pop()
  const dir = dirname(target)
  return base === name && (AGENT_LOFT_PATH_SEGMENT.test(dir) || OPT_INSTALL_SEGMENT.test(dir))
}

/** The target of an old link Agent Loft 1.7.x registered, or null for anything else. */
function readOurLinkTarget(linkPath: string, name: string): string | null {
  try {
    if (!lstatSync(linkPath).isSymbolicLink()) {
      return null
    }
    const raw = readlinkSync(linkPath)
    const target = isAbsolute(raw) ? raw : resolve(dirname(linkPath), raw)
    return isAgentLoftLegacyLauncherTarget(target, name) ? target : null
  } catch {
    return null
  }
}

/** The current launcher beside the old one; an AppImage's stable launcher is created now, not at first run. */
function findOrCreateLauncher(oldTarget: string): string | null {
  const launcher = join(dirname(oldTarget), LOFT_CLI_COMMAND_NAME)
  if (existsSync(launcher)) {
    return launcher
  }
  const cacheRoot = /^(.*[\\/]orca[\\/]appimage)[\\/]/i.exec(oldTarget)?.[1]
  if (cacheRoot) {
    return ensureAppImageStableLauncher(cacheRoot)
  }
  return null
}

function isWorkingExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}

type LinkOutcome = 'migrated' | 'kept' | 'pending'

/** Creates the new link first, so a failure never leaves the person without a working command. */
function migrateLink(
  dir: string,
  name: string,
  oldTarget: string,
  log: (message: string) => void
): LinkOutcome {
  const linkPath = join(dir, name)
  const launcher = findOrCreateLauncher(oldTarget)
  // A link whose app is already gone has nothing to preserve.
  if (!launcher && existsSync(oldTarget)) {
    log(`kept the old ${name} link ${linkPath}: no ${LOFT_CLI_COMMAND_NAME} launcher yet`)
    return 'pending'
  }
  const replacement = join(dir, LOFT_CLI_COMMAND_NAME)
  try {
    if (launcher && !isWorkingExecutable(replacement)) {
      // A dangling agent-loft link would leave nothing working once the old one is gone.
      if (lstatSync(replacement, { throwIfNoEntry: false })?.isSymbolicLink()) {
        rmSync(replacement, { force: true })
      }
      if (!lstatSync(replacement, { throwIfNoEntry: false })) {
        symlinkSync(launcher, replacement)
        log(`linked ${replacement} to ${launcher}`)
      }
    }
    if (launcher && !isWorkingExecutable(replacement)) {
      log(`kept the old ${name} link ${linkPath}: ${replacement} does not run`)
      return 'kept'
    }
    rmSync(linkPath, { force: true })
    log(`removed the old ${name} link ${linkPath}`)
    return 'migrated'
  } catch (error) {
    // Root-owned links in /usr/local/bin stay; the user can delete them.
    log(`could not replace ${linkPath}: ${String(error)}`)
    return 'kept'
  }
}

/** 1.7.x's Linux serve and SSH hosts wrote a marked bare-command script; a person's own file is kept. */
function removeOwnedDispatcher(path: string, log: (message: string) => void): void {
  try {
    if (
      lstatSync(path).isFile() &&
      readFileSync(path, 'utf8').split('\n')[1] === LEGACY_BARE_DISPATCHER_MARKER
    ) {
      rmSync(path, { force: true })
      log(`removed the old ${LEGACY_CLI_COMMAND} dispatcher ${path}`)
    }
  } catch {
    // Absent or unreadable: nothing of ours to remove.
  }
}

/** Removes links 1.7.x registered under the removed command names, leaving any other link alone. */
export function removeLegacyCommandLinks(
  context: HomeMigrationContext & { systemBinDir?: string }
): MigrationStepResult {
  const dirs = [join(context.homeDir, '.local', 'bin'), context.systemBinDir ?? '/usr/local/bin']
  let pending = false
  for (const dir of dirs) {
    for (const name of LEGACY_COMMAND_NAMES) {
      removeOwnedDispatcher(join(dir, name), context.log)
      const target = readOurLinkTarget(join(dir, name), name)
      if (target && migrateLink(dir, name, target, context.log) === 'pending') {
        pending = true
      }
    }
  }
  return pending
    ? { status: 'deferred', reason: 'the new launcher is not installed yet' }
    : { status: 'done' }
}
