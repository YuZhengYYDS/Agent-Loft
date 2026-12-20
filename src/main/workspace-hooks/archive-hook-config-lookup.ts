import type { Stats } from 'node:fs'
import { stat } from 'node:fs/promises'
import { readNodeFileWithinLimit } from '../../shared/file-content/node-bounded-file-reader'
import { resolveHookCommandSourcePolicy } from '../../shared/workspace-setup/hooks/hook-command-source-policy'
import type { WorkspaceHookOwner } from '../../shared/workspace-setup/hooks/workspace-hook-owner'
import { parseLoftYaml } from '../../shared/workspace-setup/loft-yaml'
import { MAX_LOFT_YAML_BYTES } from '../../shared/workspace-setup/loft-yaml-file-limit'
import type { LoftHooks } from '../../shared/workspace-setup/loft-yaml-hook-types'
import { getEffectiveHooksFromConfig } from './effective-hook-config'
import { loftYamlPathAsync } from './hooks'

const MAX_CACHED_LOFT_YAML_ENTRIES = 128

const cachedLoftYamlHooks = new Map<string, { fingerprint: string; hooks: LoftHooks | null }>()
const inFlightLoftYamlLoads = new Map<string, Promise<LoftHooks | null>>()

const statFingerprint = (s: Stats): string => `${s.mtimeMs}:${s.ctimeMs}:${s.size}:${s.ino}`

function rememberLoftYamlHooks(path: string, fingerprint: string, hooks: LoftHooks | null): void {
  cachedLoftYamlHooks.delete(path)
  cachedLoftYamlHooks.set(path, { fingerprint, hooks })
  if (cachedLoftYamlHooks.size > MAX_CACHED_LOFT_YAML_ENTRIES) {
    const oldest = cachedLoftYamlHooks.keys().next().value
    if (oldest !== undefined) {
      cachedLoftYamlHooks.delete(oldest)
    }
  }
}

export async function loadHooksAsync(repoPath: string): Promise<LoftHooks | null> {
  const yamlPath = await loftYamlPathAsync(repoPath)
  let fileStats: Stats
  try {
    fileStats = await stat(yamlPath)
  } catch {
    cachedLoftYamlHooks.delete(yamlPath)
    return null
  }
  if (!fileStats.isFile() || fileStats.size > MAX_LOFT_YAML_BYTES) {
    cachedLoftYamlHooks.delete(yamlPath)
    return null
  }
  const fingerprint = statFingerprint(fileStats)
  const cached = cachedLoftYamlHooks.get(yamlPath)
  if (cached?.fingerprint === fingerprint) {
    rememberLoftYamlHooks(yamlPath, cached.fingerprint, cached.hooks)
    return cached.hooks
  }
  // Key pending loads by path + stat fingerprint so edits during an in-flight read never serve stale hooks.
  const loadKey = `${yamlPath}\0${fingerprint}`
  const pending = inFlightLoftYamlLoads.get(loadKey)
  if (pending) {
    return pending
  }
  const load = readNodeFileWithinLimit(yamlPath, MAX_LOFT_YAML_BYTES, { regularFileOnly: true })
    .then(({ buffer, stats: readStats }) => {
      const hooks = parseLoftYaml(buffer.toString('utf-8'))
      rememberLoftYamlHooks(yamlPath, statFingerprint(readStats), hooks)
      return hooks
    })
    .catch(() => {
      cachedLoftYamlHooks.delete(yamlPath)
      return null
    })
    .finally(() => {
      if (inFlightLoftYamlLoads.get(loadKey) === load) {
        inFlightLoftYamlLoads.delete(loadKey)
      }
    })
  inFlightLoftYamlLoads.set(loadKey, load)
  return load
}

export async function hasEffectiveArchiveScriptAsync(
  repo: WorkspaceHookOwner,
  worktreePath?: string,
  options: { canReadFilesystem?: () => Promise<boolean> } = {}
): Promise<boolean> {
  const localArchive = repo.hookSettings?.scripts.archive?.trim()
  const policy = resolveHookCommandSourcePolicy(repo.hookSettings?.commandSourcePolicy, {
    hasLocalScript: Boolean(localArchive)
  })
  if (policy === 'local-only') {
    return Boolean(localArchive)
  }
  if (policy === 'run-both' && localArchive) {
    return true
  }
  if (options.canReadFilesystem && !(await options.canReadFilesystem())) {
    return false
  }
  const yamlHooks = await loadHooksAsync(worktreePath ?? repo.path)
  return Boolean(getEffectiveHooksFromConfig(repo, yamlHooks)?.scripts.archive)
}
