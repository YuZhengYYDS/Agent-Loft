// PTY and structured children must reach this app's CLI regardless of global registration.
import { delimiter, dirname, join } from 'node:path'
import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { readInheritedPath } from '../../ipc/pty/host-env/path'
import { resolvePathEnvKey } from '../../pty/environment/windows-path-segment-merge'
import { ensureLinuxTerminalLoftCliShimDir } from './linux-terminal-orca-cli-shim'
import { getBundledLauncherPath } from '../packaged-assets/bundled-cli-launcher-path'
import { LOFT_CLI_COMMAND_NAME } from '../../../shared/cli/orca-cli-command-name'
import {
  LEGACY_DOT_DIR,
  LEGACY_MACHINE_DIR_PREFIX
} from '../../../shared/legacy/orca-persisted-names'
import { DEV_COMMAND_NAME } from '../installation/cli-install-constants'

// remove in 1.9.0: a server started inside a 1.7.x pane inherits that pane's folder of orca forwarders.
const RETIRED_CLI_BIN_RE = new RegExp(
  `/(?:${LEGACY_DOT_DIR}|${LEGACY_MACHINE_DIR_PREFIX}[a-f0-9]{8})/cli/bin$`.replaceAll('.', '\\.')
)

function isRetiredCliBinDir(entry: string, userDataPath: string): boolean {
  const slashed = (value: string) => value.replaceAll('\\', '/').replace(/\/+$/, '')
  return (
    slashed(entry) === `${slashed(userDataPath)}/cli/bin` || RETIRED_CLI_BIN_RE.test(slashed(entry))
  )
}

export type LoftCliChildPathOptions = {
  isPackaged: boolean
  userDataPath: string
  resourcesPath?: string | null
  /** Test seam — production reads the real platform, which is what every branch below assumes. */
  platform?: NodeJS.Platform
}

/** Return the launcher path so children can bypass login shells that reorder PATH; null if unavailable. */
export function prependLoftCliDirToChildPath(
  env: Record<string, string>,
  opts: LoftCliChildPathOptions
): string | null {
  const platform = opts.platform ?? process.platform
  delete env.AGENT_LOFT_CLI_BIN_DIR
  // Honor injected Windows platforms when tests run on another host.
  const pathDelimiter = platform === 'win32' ? ';' : delimiter
  const hostLauncher = hasAppEnvironment() ? getAppEnvironment().getCliLauncherPath?.() : null
  if (hostLauncher) {
    const binDir = dirname(hostLauncher)
    const inheritedEntries = readInheritedPath(env, platform)
      .split(pathDelimiter)
      .filter(
        (entry) =>
          entry.length > 0 && entry !== binDir && !isRetiredCliBinDir(entry, opts.userDataPath)
      )
    env[resolvePathEnvKey(env, platform)] = [binDir, ...inheritedEntries].join(pathDelimiter)
    if (platform !== 'win32') {
      env.AGENT_LOFT_CLI_BIN_DIR = binDir
    }
    env.AGENT_LOFT_USER_DATA_PATH = opts.userDataPath
    env.AGENT_LOFT_CLI_COMMAND = hostLauncher
    return hostLauncher
  }
  // Development children must reach their build rather than a globally installed release.
  if (!opts.isPackaged) {
    const devCliBin = join(opts.userDataPath, 'cli', 'bin')
    if (platform !== 'win32') {
      env.AGENT_LOFT_CLI_BIN_DIR = devCliBin
    }
    const inheritedPath = readInheritedPath(env, platform)
    // Empty PATH segments can execute commands from cwd; avoid a trailing delimiter.
    env[resolvePathEnvKey(env, platform)] = inheritedPath
      ? `${devCliBin}${pathDelimiter}${inheritedPath}`
      : devCliBin
    return join(devCliBin, platform === 'win32' ? `${DEV_COMMAND_NAME}.cmd` : DEV_COMMAND_NAME)
  } else if (platform === 'linux') {
    // Managed children reach this app's CLI through a private shim dir.
    const shimDir = ensureLinuxTerminalLoftCliShimDir({ userDataPath: opts.userDataPath })
    if (shimDir) {
      env.AGENT_LOFT_CLI_BIN_DIR = shimDir
      const inheritedEntries = readInheritedPath(env, platform)
        .split(pathDelimiter)
        .filter((entry) => entry.length > 0 && entry !== shimDir)
      env.PATH = [shimDir, ...inheritedEntries].join(pathDelimiter)
      const launcher = join(shimDir, LOFT_CLI_COMMAND_NAME)
      env.AGENT_LOFT_CLI_COMMAND = launcher
      env.AGENT_LOFT_USER_DATA_PATH = opts.userDataPath
      return launcher
    }
  } else if (opts.resourcesPath && (platform === 'darwin' || platform === 'win32')) {
    const bundledCliBin = join(opts.resourcesPath, 'bin')
    if (platform === 'darwin') {
      env.AGENT_LOFT_CLI_BIN_DIR = bundledCliBin
    }
    const inheritedPath = readInheritedPath(env, platform)
    env[resolvePathEnvKey(env, platform)] = inheritedPath
      ? `${bundledCliBin}${pathDelimiter}${inheritedPath}`
      : bundledCliBin
    // Why the native launcher on Windows: `orca.cmd` refuses message bodies cmd.exe would mangle.
    const launcher = getBundledLauncherPath(platform, opts.resourcesPath)
    if (launcher && platform === 'darwin') {
      env.AGENT_LOFT_CLI_COMMAND = launcher
      env.AGENT_LOFT_USER_DATA_PATH = opts.userDataPath
    }
    return launcher
  }
  return null
}
