import { join, resolve } from 'node:path'
import { removalKeys } from '../../../shared/loft-env'

export const OPENCODE_LEGACY_HOOKS_DIR = 'opencode-hooks'
export const OPENCODE2_LEGACY_HOOKS_DIR = 'opencode2-hooks'

// Pre-1.4.209 shells and background services may still load this inherited directory.
export function getOpenCodeLegacySharedConfigDir(
  userDataPath: string,
  legacyHooksDir: string
): string {
  return join(userDataPath, legacyHooksDir, 'shared')
}

export function isOpenCodeLegacySharedConfigDir(
  configDir: string | undefined,
  userDataPath: string
): boolean {
  return (
    configDir !== undefined &&
    [OPENCODE_LEGACY_HOOKS_DIR, OPENCODE2_LEGACY_HOOKS_DIR].some(
      (hooksDir) =>
        normalizeConfigPath(configDir) ===
        normalizeConfigPath(getOpenCodeLegacySharedConfigDir(userDataPath, hooksDir))
    )
  )
}

function normalizeConfigPath(path: string): string {
  const resolved = resolve(path)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

// Remove the old spellings in 1.9.0: a surviving 1.7.x daemon tests ORCA_OPENCODE_CONFIG_DIR in envToDelete.
export const OPENCODE_CONFIG_DIR_ENV_KEYS: readonly string[] = removalKeys([
  'OPENCODE_CONFIG_DIR',
  'AGENT_LOFT_OPENCODE_CONFIG_DIR',
  'AGENT_LOFT_OPENCODE_SOURCE_CONFIG_DIR'
])

/** Carries retired inherited paths through providers that merge their environment later. */
export function getLegacyOpenCodeEnvKeysToDelete(
  env: Record<string, string | undefined> | undefined,
  userDataPath: string,
  inherited: Record<string, string | undefined> = process.env
): string[] {
  return OPENCODE_CONFIG_DIR_ENV_KEYS.filter((key) =>
    isOpenCodeLegacySharedConfigDir(env?.[key] ?? inherited[key], userDataPath)
  )
}
