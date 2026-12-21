import { randomUUID } from 'node:crypto'
import { chmod, mkdir, readFile, readdir, rename, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  LOFT_CLI_COMMAND_NAME,
  LOFT_CLI_LAUNCHER_DIR_NAME
} from '../../../shared/cli/orca-cli-command-name'
import {
  LEGACY_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
} from '../../../shared/legacy/orca-persisted-names'
import { ORCAD_CLI_ENTRY_FILENAME } from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import { LOFTD_SLOT_BINARY_CANDIDATES } from '../../../shared/remote-runtime/loftd-distribution/loftd-slot-entry-names'
import { nodeFileContentsEqual } from '../../../shared/file-content/node-file-content-equality'
import { buildUnixCliLauncher } from '../../cli/launchers/cli-dev-launcher'
import { writeFileAtomically } from '../../filesystem/atomic-file-publication'
import { isBunAotExecutable } from '../../../shared/runtime/bun-compiled-executable'
import {
  isBunCompiledExecutable,
  resolveLoftdInstallRoot,
  resolveUserDataPath
} from '../host-runtime/loftd-app-paths'

// The native Windows launcher selects server mode when this sibling config exists.
export const LOFTD_WINDOWS_CLI_LAUNCHER_CONFIG_FILENAME = 'orca-launcher.cfg'
const RETIRED_LAUNCHER_SUFFIX = '.retired'

let launcherPath: string | null = null

export function getLoftdCliLauncherPath(): string | null {
  return launcherPath
}

export async function prepareLoftdCliLauncher(): Promise<void> {
  launcherPath = null
  const installRoot = resolveLoftdInstallRoot()
  const entry = join(installRoot, ...ORCAD_CLI_ENTRY_FILENAME.split('/'))
  const aotRuntime = isBunAotExecutable()
  // Older slots and source-only runs may lack the CLI (AOT binaries compile the CLI internally).
  if (!aotRuntime && !existsSync(entry)) {
    return
  }
  const userDataPath = resolveUserDataPath()
  const binDir = join(userDataPath, 'cli', LOFT_CLI_LAUNCHER_DIR_NAME)
  const legacyBinDir = join(userDataPath, 'cli', 'bin')
  if (process.platform === 'win32') {
    launcherPath = await prepareWindowsLauncher(
      installRoot,
      entry,
      userDataPath,
      binDir,
      legacyBinDir
    )
    return
  }
  const script = buildUnixCliLauncher(
    process.execPath,
    entry,
    userDataPath,
    aotRuntime ? 'bun-aot' : isBunCompiledExecutable() ? 'bun-compiled' : 'node'
  )
  await mkdir(binDir, { recursive: true })
  await publishUnixLauncher(join(binDir, LOFT_CLI_COMMAND_NAME), script)
  // remove in 1.9.0: panes that outlive a 1.7.x daemon handover still run these old names.
  if (existsSync(legacyBinDir)) {
    for (const name of [LOFT_CLI_COMMAND_NAME, LEGACY_CLI_COMMAND, LEGACY_IDE_CLI_COMMAND]) {
      const path = join(legacyBinDir, name)
      if (existsSync(path)) {
        await publishUnixLauncher(path, script)
      }
    }
  }
  launcherPath = join(binDir, LOFT_CLI_COMMAND_NAME)
}

async function publishUnixLauncher(path: string, script: string): Promise<void> {
  const current = await readFile(path, 'utf8').catch(() => null)
  if (current !== script) {
    writeFileAtomically(path, script, { mode: 0o700 })
  }
  await chmod(path, 0o700)
}

export function buildWindowsCliLauncherConfig(
  nodePath: string,
  cliEntryPath: string,
  userDataPath: string,
  runtimeKind: 'node' | 'bun-compiled' | 'bun-aot' = 'node'
): string {
  const runtimeLine =
    runtimeKind === 'bun-aot'
      ? 'runtime=bun-aot\n'
      : runtimeKind === 'bun-compiled'
        ? 'runtime=bun-compiled\n'
        : ''
  return `node=${nodePath}\ncli=${cliEntryPath}\nuser-data=${userDataPath}\n${runtimeLine}`
}

/** Native exe preserves arguments that cmd.exe reparses through batch %*. */
async function prepareWindowsLauncher(
  installRoot: string,
  entry: string,
  userDataPath: string,
  binDir: string,
  legacyBinDir: string
): Promise<string | null> {
  const source = LOFTD_SLOT_BINARY_CANDIDATES.windowsCliLauncher
    .map((name) => join(installRoot, ...name.split('/')))
    .find((path) => existsSync(path))
  if (!source) {
    return null
  }
  const path = join(binDir, `${LOFT_CLI_COMMAND_NAME}.exe`)
  await mkdir(binDir, { recursive: true })
  await removeRetiredLaunchers(binDir)
  const binary = await readFile(source)
  const config = buildWindowsCliLauncherConfig(
    process.execPath,
    entry,
    userDataPath,
    isBunAotExecutable() ? 'bun-aot' : isBunCompiledExecutable() ? 'bun-compiled' : 'node'
  )
  await publishWindowsLauncher(path, binary)
  await publishWindowsLauncherConfig(binDir, config)
  // remove in 1.9.0: panes that outlive a 1.7.x daemon handover still run the old names.
  if (existsSync(legacyBinDir)) {
    await removeRetiredLaunchers(legacyBinDir)
    for (const name of [LOFT_CLI_COMMAND_NAME, LEGACY_CLI_COMMAND]) {
      const target = join(legacyBinDir, `${name}.exe`)
      if (existsSync(target)) {
        await publishWindowsLauncher(target, binary)
      }
    }
    await publishWindowsLauncherConfig(legacyBinDir, config)
  }
  return path
}

async function publishWindowsLauncher(target: string, binary: Buffer): Promise<void> {
  if (await nodeFileContentsEqual(target, binary).catch(() => false)) {
    return
  }
  try {
    writeFileAtomically(target, binary)
  } catch {
    // Windows locks running images against overwrite but allows retirement by rename.
    await rename(target, `${target}.${randomUUID()}${RETIRED_LAUNCHER_SUFFIX}`)
    writeFileAtomically(target, binary)
  }
}

async function publishWindowsLauncherConfig(binDir: string, config: string): Promise<void> {
  const configPath = join(binDir, LOFTD_WINDOWS_CLI_LAUNCHER_CONFIG_FILENAME)
  if ((await readFile(configPath, 'utf8').catch(() => null)) !== config) {
    writeFileAtomically(configPath, config)
  }
}

async function removeRetiredLaunchers(binDir: string): Promise<void> {
  const names = await readdir(binDir).catch(() => [])
  const prefixes = [`${LEGACY_CLI_COMMAND}.exe.`, `${LOFT_CLI_COMMAND_NAME}.exe.`]
  await Promise.all(
    names
      .filter(
        (name) =>
          prefixes.some((prefix) => name.startsWith(prefix)) &&
          name.endsWith(RETIRED_LAUNCHER_SUFFIX)
      )
      // Running retired images remain until a later cleanup.
      .map((name) => rm(join(binDir, name), { force: true }).catch(() => {}))
  )
}
