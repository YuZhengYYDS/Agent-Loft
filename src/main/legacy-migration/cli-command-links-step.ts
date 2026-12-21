import { lstatSync, readlinkSync, rmSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import {
  LEGACY_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
} from '../../shared/legacy/orca-persisted-names'
import type { HomeMigrationContext } from './home-folder-steps'
import type { MigrationStepResult } from './migration-runner'

const LEGACY_COMMAND_NAMES: readonly string[] = [LEGACY_CLI_COMMAND, LEGACY_IDE_CLI_COMMAND]
// Agent Loft's own homes: its app bundle and install folders, never an upstream Orca install.
const AGENT_LOFT_PATH_SEGMENT =
  /(^|[\\/])(Agent Loft[^\\/]*\.app|Agent Loft[^\\/]*|\.agent-loft|agent-loft)([\\/]|$)/

/** Whether a link named `name` pointing at `target` is a launcher alias Agent Loft 1.7.x registered. */
export function isAgentLoftLegacyLauncherTarget(target: string, name: string): boolean {
  const base = target.split(/[\\/]/).pop()
  return base === name && AGENT_LOFT_PATH_SEGMENT.test(dirname(target))
}

function removeIfOurs(linkPath: string, name: string, log: (message: string) => void): void {
  let stat
  try {
    stat = lstatSync(linkPath)
  } catch {
    return
  }
  if (!stat.isSymbolicLink()) {
    return
  }
  const raw = readlinkSync(linkPath)
  const target = isAbsolute(raw) ? raw : resolve(dirname(linkPath), raw)
  if (!isAgentLoftLegacyLauncherTarget(target, name)) {
    return
  }
  try {
    rmSync(linkPath, { force: true })
    log(`removed the old ${name} link ${linkPath}`)
  } catch (error) {
    // Root-owned links in /usr/local/bin stay; the user can delete them.
    log(`could not remove ${linkPath}: ${String(error)}`)
  }
}

/** Removes links 1.7.x registered under the removed command names, leaving any other link alone. */
export function removeLegacyCommandLinks(
  context: HomeMigrationContext & { systemBinDir?: string }
): MigrationStepResult {
  const dirs = [join(context.homeDir, '.local', 'bin'), context.systemBinDir ?? '/usr/local/bin']
  for (const dir of dirs) {
    for (const name of LEGACY_COMMAND_NAMES) {
      removeIfOurs(join(dir, name), name, context.log)
    }
  }
  return { status: 'done' }
}
