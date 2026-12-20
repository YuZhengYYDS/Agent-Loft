import { readFileSync, rmdirSync, readdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import {
  LEGACY_AGENT_HOOK_ENV_PREFIX,
  LEGACY_OPENCODE2_STATUS_PLUGIN_FILE,
  LEGACY_OPENCODE_STATUS_PLUGIN_FILE
} from '../../../legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../loft-persisted-names'
import { unregisterOpenCodeTuiPlugin } from './opencode-tui-config-registration'
import { openCodeTuiPluginDirName } from './opencode-tui-plugin-install'

/** 1.7.x's file name for each 1.8.0 status plugin. */
export const LEGACY_OPENCODE_PLUGIN_FILE_BY_CURRENT: Readonly<Record<string, string>> = {
  [LOFT_AGENT_CONFIG_NAMES.opencodeStatusPlugin]: LEGACY_OPENCODE_STATUS_PLUGIN_FILE,
  [LOFT_AGENT_CONFIG_NAMES.opencode2StatusPlugin]: LEGACY_OPENCODE2_STATUS_PLUGIN_FILE
}

// Every generated status plugin reads the hook endpoint variables; 1.7.0's only the old prefix.
const STATUS_PLUGIN_MARKERS = ['AGENT_LOFT_AGENT_HOOK_', LEGACY_AGENT_HOOK_ENV_PREFIX]

function isStatusPlugin(path: string): boolean {
  try {
    const source = readFileSync(path, 'utf8')
    return STATUS_PLUGIN_MARKERS.some((marker) => source.includes(marker))
  } catch {
    return false
  }
}

/**
 * Removes 1.7.x's copy of a status plugin from an OpenCode config dir: the server file, its TUI
 * copy and that copy's `tui.json` entry. OpenCode loads every plugin file, so a leftover would
 * report each event twice. A user's file of that name (without the hook variables) stays.
 */
export function removeLegacyOpenCodeStatusPlugin(
  configDir: string,
  currentFileName: string,
  ownership: 'canonical' | 'overlay'
): void {
  const legacy = LEGACY_OPENCODE_PLUGIN_FILE_BY_CURRENT[currentFileName]
  if (!legacy) {
    return
  }
  const pluginsDir = join(configDir, 'plugins')
  const serverPath = join(pluginsDir, legacy)
  if (isStatusPlugin(serverPath)) {
    unlinkSync(serverPath)
  }
  const tuiDir = join(pluginsDir, openCodeTuiPluginDirName(legacy))
  const tuiEntry = join(tuiDir, 'tui.js')
  if (isStatusPlugin(tuiEntry)) {
    // Config first: if its rewrite fails, tui.js stays so the listed plugin still loads.
    unregisterOpenCodeTuiPlugin(configDir, tuiEntry, ownership)
    unlinkSync(tuiEntry)
    if (readdirSync(tuiDir).length === 0) {
      rmdirSync(tuiDir)
    }
  }
}
