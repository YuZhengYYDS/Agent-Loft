import {
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { basename, dirname, isAbsolute, join } from 'node:path'
import {
  LEGACY_AGENT_HOOKS_DIR,
  LEGACY_COPILOT_HOOK_FILE,
  LEGACY_DOT_DIR,
  LEGACY_GROK_HOOK_FILE,
  LEGACY_GROK_SYMLINK_CLEANUP_SUFFIX,
  LEGACY_KIRO_HOOK_FILE
} from '../../shared/legacy/orca-persisted-names'
import {
  LOFT_AGENT_CONFIG_NAMES,
  LOFT_AGENT_HOOKS_FOLDER,
  LOFT_DOT_DIR
} from '../../shared/loft-persisted-names'
import { moveLegacyPath } from './legacy-moves'
import type { MigrationStepResult } from './migration-runner'

export type AgentHooksFolderContext = {
  homeDir: string
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
  log(message: string): void
}

const LEGACY_FOLDER_SEGMENT = LEGACY_AGENT_HOOKS_DIR.replace(/^\/|\/$/g, '').split('/')
const SEPARATOR = String.raw`(?:\\\\|\\|/)`
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
/**
 * `.orca<sep>agent-hooks<sep>` after a path start, in any spelling a config stores: POSIX,
 * Windows, JSON-escaped Windows, `$HOME/…`, `${HOME-}/…` and PowerShell `'.orca\agent-hooks\…'`.
 */
const LEGACY_FOLDER_REFERENCE = new RegExp(
  String.raw`(^|[\\/'"\s=:])${escapeRegExp(LEGACY_FOLDER_SEGMENT[0])}(${SEPARATOR})${escapeRegExp(LEGACY_FOLDER_SEGMENT[1])}(${SEPARATOR})`,
  'g'
)
const MAX_CONFIG_BYTES = 4 * 1024 * 1024

/** Points every `.orca/agent-hooks/` reference in `text` at `.agent-loft/agent-hooks/`. */
export function rewriteAgentHooksFolderReferences(text: string): string {
  return text.replace(
    LEGACY_FOLDER_REFERENCE,
    (_match, lead: string, sep1: string, sep2: string) =>
      `${lead}${LOFT_DOT_DIR}${sep1}${LOFT_AGENT_HOOKS_FOLDER}${sep2}`
  )
}

function envDir(env: NodeJS.ProcessEnv, name: string, fallback: string): string {
  const value = env[name]?.trim()
  return value && isAbsolute(value) ? value : fallback
}

function listJsonFiles(dir: string): string[] {
  try {
    return readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => join(dir, name))
  } catch {
    return []
  }
}

/** Dedicated hook files 1.7.x named after the old product; each moves to its new name. */
export function dedicatedHookFiles(
  context: Pick<AgentHooksFolderContext, 'homeDir' | 'env'>
): { legacy: string; current: string; symlinkMarker?: boolean }[] {
  const env = context.env ?? process.env
  const home = context.homeDir
  const copilot = join(envDir(env, 'COPILOT_HOME', join(home, '.copilot')), 'hooks')
  const grok = join(envDir(env, 'GROK_HOME', join(home, '.grok')), 'hooks')
  const kiro = join(envDir(env, 'KIRO_HOME', join(home, '.kiro')), 'hooks')
  return [
    {
      legacy: join(copilot, LEGACY_COPILOT_HOOK_FILE),
      current: join(copilot, LOFT_AGENT_CONFIG_NAMES.copilotHookFile)
    },
    {
      legacy: join(grok, LEGACY_GROK_HOOK_FILE),
      current: join(grok, LOFT_AGENT_CONFIG_NAMES.grokHookFile),
      symlinkMarker: true
    },
    {
      legacy: join(kiro, LEGACY_KIRO_HOOK_FILE),
      current: join(kiro, LOFT_AGENT_CONFIG_NAMES.kiroHookFile)
    }
  ]
}

/**
 * Agent configs 1.7.x wrote hook commands into. Codex is not listed: its hooks carry a form marker
 * and Codex trusts them by hash, so its reconcile converts them (form 4) and keeps the approvals.
 */
export function agentHookConfigFiles(
  context: Pick<AgentHooksFolderContext, 'homeDir' | 'env' | 'platform'>
): string[] {
  const env = context.env ?? process.env
  const home = context.homeDir
  const platform = context.platform ?? process.platform
  const xdgConfig = envDir(env, 'XDG_CONFIG_HOME', join(home, '.config'))
  const factory = join(envDir(env, 'FACTORY_HOME_OVERRIDE', home), '.factory')
  const kiro = envDir(env, 'KIRO_HOME', join(home, '.kiro'))
  const devin =
    platform === 'win32'
      ? join(envDir(env, 'APPDATA', join(home, 'AppData', 'Roaming')), 'devin', 'config.json')
      : join(home, '.config', 'devin', 'config.json')
  return [
    join(envDir(env, 'CLAUDE_CONFIG_DIR', join(home, '.claude')), 'settings.json'),
    join(home, '.claude', 'settings.json'),
    ...['.openclaude', '.qoder', '.qoder-cn', '.codebuddy'].map((dir) =>
      join(home, dir, 'settings.json')
    ),
    join(envDir(env, 'QWEN_HOME', join(home, '.qwen')), 'settings.json'),
    join(home, '.gemini', 'settings.json'),
    join(home, '.gemini', 'config', 'hooks.json'),
    join(home, '.gemini', 'antigravity-cli', 'settings.json'),
    join(home, '.cursor', 'hooks.json'),
    join(factory, 'settings.json'),
    join(factory, 'hooks.json'),
    join(factory, 'hooks', 'hooks.json'),
    join(home, '.commandcode', 'settings.json'),
    devin,
    join(envDir(env, 'KIMI_CODE_HOME', join(home, '.kimi-code')), 'config.toml'),
    join(xdgConfig, 'muse', 'settings.json'),
    join(home, '.zcode', 'cli', 'config.json'),
    join(home, '.zcode', 'cli', 'setting.json'),
    join(envDir(env, 'DSH_HOME', join(home, '.dsh')), 'cordis.patch.yml'),
    join(envDir(env, 'JCODE_HOME', join(home, '.jcode')), 'config.toml'),
    ...listJsonFiles(join(kiro, 'agents')),
    ...dedicatedHookFiles(context).flatMap((file) => [file.legacy, file.current])
  ]
}

/** Rewrites one file in place (through a symlink to its target), keeping its mode. */
function rewriteFile(path: string, log: (message: string) => void): boolean {
  let target: string
  try {
    target = realpathSync(path)
  } catch {
    return false
  }
  const stats = statSync(target)
  if (!stats.isFile() || stats.size > MAX_CONFIG_BYTES) {
    return false
  }
  const text = readFileSync(target, 'utf8')
  const next = rewriteAgentHooksFolderReferences(text)
  if (next === text) {
    return false
  }
  const temp = join(dirname(target), `.${basename(target)}.${process.pid}.agent-loft-migration`)
  try {
    writeFileSync(temp, next, { mode: stats.mode & 0o7777 })
    renameSync(temp, target)
  } finally {
    rmSync(temp, { force: true })
  }
  log(`pointed hook commands in ${path} at ${LOFT_DOT_DIR}/${LOFT_AGENT_HOOKS_FOLDER}`)
  return true
}

function exists(path: string): boolean {
  try {
    lstatSync(path)
    return true
  } catch {
    return false
  }
}

/** The old file moves when the new name is free; otherwise the installer strips it on its next run. */
function moveDedicatedHookFiles(context: AgentHooksFolderContext): void {
  for (const file of dedicatedHookFiles(context)) {
    if (!exists(file.legacy) || exists(file.current)) {
      continue
    }
    renameSync(file.legacy, file.current)
    context.log(`moved ${file.legacy} to ${file.current}`)
    if (file.symlinkMarker) {
      moveLegacyPath(
        `${file.legacy}${LEGACY_GROK_SYMLINK_CLEANUP_SUFFIX}`,
        `${file.current}${LOFT_AGENT_CONFIG_NAMES.grokSymlinkCleanupSuffix}`,
        { log: context.log }
      )
    }
  }
}

/**
 * `1.8.0/agent-hooks-folder`: `~/.orca/agent-hooks` → `~/.agent-loft/agent-hooks`, then every
 * hook command that points into it. Scripts move first; a crash before the rewrite leaves commands
 * the next run (or each agent's reconcile, which matches the script by name) points at them.
 */
export function moveAgentHooksFolder(context: AgentHooksFolderContext): MigrationStepResult {
  const from = join(context.homeDir, LEGACY_DOT_DIR, LEGACY_FOLDER_SEGMENT[1])
  const to = join(context.homeDir, LOFT_DOT_DIR, LOFT_AGENT_HOOKS_FOLDER)
  // Scripts under the new name are the ones the 1.8.0 installers keep current.
  moveLegacyPath(from, to, { log: context.log, whenBothPresent: 'drop-old-if-new-valid' })
  const failures: unknown[] = []
  const attempt = (action: () => void): void => {
    try {
      action()
    } catch (error) {
      failures.push(error)
      context.log(String(error))
    }
  }
  attempt(() => moveDedicatedHookFiles(context))
  const files = new Set([
    ...agentHookConfigFiles(context),
    // DSH and Muse keep their hook tables next to the scripts.
    ...listJsonFiles(to)
  ])
  for (const file of files) {
    attempt(() => rewriteFile(file, context.log))
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} hook configs were not updated`)
  }
  return { status: 'done' }
}
