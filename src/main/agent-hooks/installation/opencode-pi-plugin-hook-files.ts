import { randomUUID } from 'node:crypto'
import {
  chmod,
  lstat,
  readdir,
  readFile,
  realpath,
  rm,
  rmdir,
  stat,
  unlink
} from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseTree, type ParseError } from 'jsonc-parser'
import { resolveOpenCodeConfigDirectory } from '../../../shared/agent-launch/plugins/opencode/opencode-config-directory'
import { openCodeTuiPluginDirName } from '../../../shared/agent-launch/plugins/opencode/opencode-tui-plugin-install'
import { splitByteOrderMark } from '../../../shared/text/byte-order-mark'
import { renameDurable, writeTempFileDurable } from '../../filesystem/durable-file-write'
import {
  findActiveJsonNode,
  removeJsonNode
} from '../../mcp-servers/agent-configs/json-property-removal'
import { LOFT_OPENCODE_PLUGIN_FILE } from '../../opencode/status-hooks/overlay-dir-names'
import { LOFT_PI_AGENT_STATUS_EXTENSION_FILE } from '../../pi/managed-extensions/agent-status/agent-status-extension-source'
import { LOFT_PI_PREFILL_EXTENSION_FILE } from '../../pi/managed-extensions/prefill-extension-source'
import { LOFT_PI_EXTENSION_FILE } from '../../pi/managed-extensions/titlebar-extension-source'
import { LEGACY_OPENCODE_PLUGIN_FILE_BY_CURRENT } from '../../../shared/agent-launch/plugins/opencode/opencode-legacy-plugins'
import {
  isManagedPiExtensionSource,
  LEGACY_PI_EXTENSION_FILES
} from '../../../shared/agent-launch/plugins/pi/pi-managed-extension-names'
import { LEGACY_AGENT_HOOK_ENV_PREFIX } from '../../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../shared/loft-persisted-names'

/** OpenCode and Pi load Agent Loft's status code as plugin files, outside the hook registry. */
export type PluginHookAgent = 'opencode' | 'pi' | 'omp' | 'prime-agent'

export type PluginHookFiles = { agent: PluginHookAgent; paths: string[] }

export type PluginHookRemoval = PluginHookFiles & { error: string | null }

type Locations = { homeDir?: string; openCodeConfigDir?: string }

// Every generated OpenCode plugin reads the hook endpoint variables; 1.7.0's only the old prefix.
const OPENCODE_MARKERS = ['AGENT_LOFT_AGENT_HOOK_', LEGACY_AGENT_HOOK_ENV_PREFIX]
const OPENCODE_PLUGIN_FILES = [
  LOFT_OPENCODE_PLUGIN_FILE,
  LOFT_AGENT_CONFIG_NAMES.opencode2StatusPlugin,
  ...Object.values(LEGACY_OPENCODE_PLUGIN_FILE_BY_CURRENT)
]
const PI_EXTENSION_FILES = [
  LOFT_PI_EXTENSION_FILE,
  LOFT_PI_PREFILL_EXTENSION_FILE,
  LOFT_PI_AGENT_STATUS_EXTENSION_FILE,
  ...LEGACY_PI_EXTENSION_FILES
]
const PI_HOMES: readonly { agent: PluginHookAgent; dir: string }[] = [
  { agent: 'pi', dir: '.pi' },
  { agent: 'omp', dir: '.omp' },
  { agent: 'prime-agent', dir: '.prime' }
]

async function hasMarker(path: string, isOurs: (source: string) => boolean): Promise<boolean> {
  try {
    return isOurs(await readFile(path, 'utf8'))
  } catch {
    return false
  }
}

async function withMarker(paths: string[], isOurs: (source: string) => boolean): Promise<string[]> {
  const marked = await Promise.all(paths.map((path) => hasMarker(path, isOurs)))
  return paths.filter((_, index) => marked[index])
}

const isOpenCodeStatusPlugin = (source: string): boolean =>
  OPENCODE_MARKERS.some((marker) => source.includes(marker))

function openCodeCandidates(configDir: string): string[] {
  const pluginsDir = join(configDir, 'plugins')
  return OPENCODE_PLUGIN_FILES.flatMap((file) => [
    join(pluginsDir, file),
    join(pluginsDir, openCodeTuiPluginDirName(file), 'tui.js')
  ])
}

/** Only files carrying Agent Loft's marker; a user's file with the same name is never listed. */
export async function findPluginHookFiles(locations: Locations = {}): Promise<PluginHookFiles[]> {
  const home = locations.homeDir ?? homedir()
  const configDir = locations.openCodeConfigDir ?? resolveOpenCodeConfigDirectory()
  const entries = await Promise.all([
    withMarker(openCodeCandidates(configDir), isOpenCodeStatusPlugin).then(
      (paths): PluginHookFiles => ({
        agent: 'opencode',
        paths
      })
    ),
    ...PI_HOMES.map(async ({ agent, dir }): Promise<PluginHookFiles> => ({
      agent,
      paths: await withMarker(
        PI_EXTENSION_FILES.map((file) => join(home, dir, 'agent', 'extensions', file)),
        isManagedPiExtensionSource
      )
    }))
  ])
  return entries.filter((entry) => entry.paths.length > 0)
}

async function readTextOrNull(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

// A complete, fsynced sibling is renamed over the config; writing in place truncates it first.
async function replaceTuiConfig(configPath: string, contents: string): Promise<void> {
  // A dotfile symlink stays: its file is replaced, as on install.
  const target = (await lstat(configPath)).isSymbolicLink()
    ? await realpath(configPath)
    : configPath
  // Like the hooks.json writer: no creation mode on Windows, where it only sets read-only.
  const mode = process.platform === 'win32' ? undefined : (await stat(target)).mode & 0o7777
  const tmpPath = join(dirname(target), `.${basename(target)}.${process.pid}.${randomUUID()}.tmp`)
  try {
    await writeTempFileDurable(tmpPath, contents, mode)
    if (mode !== undefined) {
      // The umask narrows a creation mode.
      await chmod(tmpPath, mode)
    }
    await renameDurable(tmpPath, target)
  } finally {
    await rm(tmpPath, { force: true }).catch(() => {})
  }
}

// OpenCode 1.x lists the TUI copy in tui.json; a dangling entry would fail its plugin load.
async function unregisterOpenCodeTuiEntry(tuiEntry: string): Promise<void> {
  const configDir = dirname(dirname(dirname(tuiEntry)))
  const href = pathToFileURL(tuiEntry).href
  for (const name of ['tui.jsonc', 'tui.json']) {
    const configPath = join(configDir, name)
    const raw = await readTextOrNull(configPath)
    if (raw === null) {
      continue
    }
    const { bom, text } = splitByteOrderMark(raw)
    const errors: ParseError[] = []
    const tree = parseTree(text, errors, { allowTrailingComma: true })
    const list = findActiveJsonNode(tree, ['plugin'])
    if (errors.length || list?.type !== 'array') {
      continue
    }
    const items = list.children ?? []
    let next = text
    // Back to front: a removal only edits text after the previous item, so earlier offsets stay valid.
    for (let index = items.length - 1; index >= 0; index--) {
      if (items[index].type === 'string' && items[index].value === href) {
        next = removeJsonNode(next, items[index], items[index - 1])
      }
    }
    if (next !== text) {
      await replaceTuiConfig(configPath, bom + next)
    }
  }
}

async function removeFile(path: string): Promise<void> {
  const isTuiEntry = path.endsWith(`${join('-tui', 'tui.js')}`)
  // Config first: if its rewrite fails, tui.js stays so the listed plugin loads and a retry finds it.
  if (isTuiEntry) {
    await unregisterOpenCodeTuiEntry(path)
  }
  await unlink(path)
  if (isTuiEntry) {
    const dir = dirname(path)
    if ((await readdir(dir)).length === 0) {
      await rmdir(dir)
    }
  }
}

export async function removePluginHookFiles(
  options: Locations & { agents?: readonly string[] } = {}
): Promise<PluginHookRemoval[]> {
  const allowed = options.agents ? new Set(options.agents) : null
  const found = (await findPluginHookFiles(options)).filter(
    (entry) => allowed === null || allowed.has(entry.agent)
  )
  return Promise.all(
    found.map(async (entry) => {
      try {
        for (const path of entry.paths) {
          await removeFile(path)
        }
        return { ...entry, error: null }
      } catch (error) {
        return { ...entry, error: error instanceof Error ? error.message : String(error) }
      }
    })
  )
}
