import { readFileSync } from 'node:fs'
import { LEGACY_PANE_ENV_NAMES } from '../../shared/legacy/orca-persisted-names'
import { isDefinitiveAbsence } from '../../shared/errors/definitive-filesystem-absence'
import { parse as parseJsonc, type ParseError } from 'jsonc-parser'
import { editJsoncPath } from '../../shared/json/jsonc-edit'
import { withoutByteOrderMark } from '../../shared/text/byte-order-mark'
import { isPlainObject } from '../agent-hooks/installation/configuration/hooks-json-read'
import {
  readCrashNulFilledHookConfigBackup,
  toHookConfigSource
} from '../agent-hooks/installation/configuration/crash-nul-filled-hook-config-backup'

const MUSE_HOOK_INPUT_ENV_VARS = [
  'AGENT_LOFT_AGENT_HOOK_PORT',
  'AGENT_LOFT_AGENT_HOOK_TOKEN',
  'AGENT_LOFT_AGENT_HOOK_ENV',
  'AGENT_LOFT_AGENT_HOOK_VERSION',
  'AGENT_LOFT_AGENT_HOOK_TRANSPORT',
  'AGENT_LOFT_AGENT_HOOK_ENDPOINT',
  'AGENT_LOFT_PANE_KEY',
  'AGENT_LOFT_TAB_ID',
  'AGENT_LOFT_WORKTREE_ID',
  'AGENT_LOFT_AGENT_LAUNCH_TOKEN'
]

// Muse strips nonstandard environment variables from managed hooks unless allowlisted.
export const MUSE_MANAGED_HOOK_ENV_VARS: readonly string[] = [
  ...MUSE_HOOK_INPUT_ENV_VARS,
  // Until 1.9.0: terminals opened by 1.7.x carry the old spellings.
  ...MUSE_HOOK_INPUT_ENV_VARS.map((name) => LEGACY_PANE_ENV_NAMES[name]),
  // Windows cmd AutoRun may need USERPROFILE or every hook exits 1.
  'USERPROFILE'
]

export function hasLoftEnvVars(config: Record<string, unknown>): boolean {
  const names: readonly unknown[] = MUSE_MANAGED_HOOK_ENV_VARS
  const listed = config.managed_hooks_env_vars
  return Array.isArray(listed) && listed.some((name) => names.includes(name))
}

export type MuseSettingsSource = {
  text: string | null
  config: Record<string, unknown>
}

export function parseMuseSettingsText(
  text: string,
  diagnosticName: string
): Record<string, unknown> | null {
  const errors: ParseError[] = []
  const parsed = parseJsonc(withoutByteOrderMark(text), errors)
  if (errors.length > 0) {
    console.warn(
      `Could not parse ${diagnosticName}: ${errors.map((e) => `offset ${e.offset} length ${e.length}`).join(', ')}`
    )
    return null
  }
  if (parsed === undefined) {
    return {}
  }
  return isPlainObject(parsed) ? parsed : null
}

export function readMuseSettingsSource(configPath: string): MuseSettingsSource | null {
  let text: string
  try {
    text = readFileSync(configPath, 'utf-8')
  } catch (error) {
    return isDefinitiveAbsence(error) ? { text: null, config: {} } : null
  }
  return (
    readCrashNulFilledHookConfigBackup(configPath, text, (backupText) =>
      parseMuseSettingsText(backupText, 'Muse settings.json.bak')
    ) ?? toHookConfigSource(text, parseMuseSettingsText(text, 'Muse settings.json'))
  )
}

export function serializeMuseSettings(
  originalText: string | null,
  managedHooksPath: string | undefined
): string {
  if (originalText === null) {
    // Muse rejects new settings without schema_version: 1.
    const config: Record<string, unknown> = { schema_version: 1 }
    if (managedHooksPath !== undefined) {
      config.managed_hooks_path = managedHooksPath
      config.managed_hooks_env_vars = MUSE_MANAGED_HOOK_ENV_VARS
    }
    return `${JSON.stringify(config, null, 2)}\n`
  }
  let text = originalText
  const parsed = parseMuseSettingsText(originalText, 'Muse settings.json')
  if (parsed?.schema_version === undefined) {
    text = editJsoncPath(text, ['schema_version'], 1)
  }
  const current = parseMuseSettingsText(text, 'Muse settings.json')
  if (current?.managed_hooks_path !== managedHooksPath) {
    text = editJsoncPath(text, ['managed_hooks_path'], managedHooksPath)
  }
  const existing = current?.managed_hooks_env_vars
  const listed = Array.isArray(existing) ? existing : []
  const loftNames: readonly string[] = MUSE_MANAGED_HOOK_ENV_VARS
  // Removal keeps only names the user added; an emptied list goes with Agent Loft's pointer.
  const nextNames =
    managedHooksPath !== undefined
      ? [
          ...new Set([
            ...listed.filter((value): value is string => typeof value === 'string'),
            ...MUSE_MANAGED_HOOK_ENV_VARS
          ])
        ]
      : listed.filter((value) => typeof value !== 'string' || !loftNames.includes(value))
  const nextValue = managedHooksPath === undefined && nextNames.length === 0 ? undefined : nextNames
  if (
    (managedHooksPath !== undefined || Array.isArray(existing)) &&
    JSON.stringify(existing) !== JSON.stringify(nextValue)
  ) {
    text = editJsoncPath(text, ['managed_hooks_env_vars'], nextValue)
  }
  return text
}
