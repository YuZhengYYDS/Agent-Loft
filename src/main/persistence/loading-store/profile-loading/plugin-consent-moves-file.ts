import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  parsePluginConsentMoves,
  PLUGIN_CONSENT_MOVES_FILE,
  type PluginConsentMoves
} from '../../../../shared/plugins/approval/plugin-consent-moves'
import { getCanonicalUserDataPath } from '../user-data-path'

/** Plugins live under the userData root, which every profile on it shares. */
export function readPluginConsentMoves(): PluginConsentMoves {
  try {
    const path = join(getCanonicalUserDataPath(), 'plugins', PLUGIN_CONSENT_MOVES_FILE)
    return parsePluginConsentMoves(JSON.parse(readFileSync(path, 'utf8')))
  } catch {
    return {}
  }
}
