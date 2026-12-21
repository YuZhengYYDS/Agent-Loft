import { existsSync, lstatSync, readFileSync, readlinkSync, rmSync, symlinkSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { LOFT_CLI_COMMAND_NAME } from '../../shared/cli/orca-cli-command-name'
import {
  LEGACY_BARE_DISPATCHER_MARKER,
  LEGACY_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
} from '../../shared/legacy/orca-persisted-names'
import type { HomeMigrationContext } from './home-folder-steps'
import type { MigrationStepResult } from './migration-runner'

const LEGACY_COMMAND_NAMES: readonly string[] = [LEGACY_CLI_COMMAND, LEGACY_IDE_CLI_COMMAND]
// Agent Loft's own homes: its app bundle and install folders, never an upstream Orca install.
const AGENT_LOFT_PATH_SEGMENT =
  /(^|[\\/])(Agent Loft[^\\/]*\.app|Agent Loft[^\\/]*|\.agent-loft|agent-loft)([\\/]|$)|[\\/]orca[\\/]appimage([\\/]|$)/i

/** Whether a link named `name` pointing at `target` is a launcher alias Agent Loft 1.7.x registered. */
export function isAgentLoftLegacyLauncherTarget(target: string, name: string): boolean {
  const base = target.split(/[\\/]/).pop()
  return base === name && AGENT_LOFT_PATH_SEGMENT.test(dirname(target))
}

function removeIfOurs(
  linkPath: string,
  name: string,
  log: (message: string) => void
): string | null {
  let stat
  try {
    stat = lstatSync(linkPath)
  } catch {
    return null
  }
  if (!stat.isSymbolicLink()) {
    return null
  }
  const raw = readlinkSync(linkPath)
  const target = isAbsolute(raw) ? raw : resolve(dirname(linkPath), raw)
  if (!isAgentLoftLegacyLauncherTarget(target, name)) {
    return null
  }
  try {
    rmSync(linkPath, { force: true })
    log(`removed the old ${name} link ${linkPath}`)
    return target
  } catch (error) {
    // Root-owned links in /usr/local/bin stay; the user can delete them.
    log(`could not remove ${linkPath}: ${String(error)}`)
    return null
  }
}

/** The person ran the old name from this folder, so give them the new one beside the launcher. */
function registerReplacement(
  dir: string,
  removedTarget: string,
  log: (message: string) => void
): void {
  const replacement = join(dir, LOFT_CLI_COMMAND_NAME)
  const launcher = join(dirname(removedTarget), LOFT_CLI_COMMAND_NAME)
  try {
    if (!existsSync(launcher) || lstatSync(replacement, { throwIfNoEntry: false })) {
      return
    }
    symlinkSync(launcher, replacement)
    log(`linked ${replacement} to ${launcher}`)
  } catch (error) {
    log(`could not link ${replacement}: ${String(error)}`)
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
  for (const dir of dirs) {
    for (const name of LEGACY_COMMAND_NAMES) {
      removeOwnedDispatcher(join(dir, name), context.log)
      const removed = removeIfOurs(join(dir, name), name, context.log)
      if (removed) {
        registerReplacement(dir, removed, context.log)
      }
    }
  }
  return { status: 'done' }
}
