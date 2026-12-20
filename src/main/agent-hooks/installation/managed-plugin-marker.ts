import { LEGACY_MANAGED_PLUGIN_MARKER } from '../../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../shared/loft-persisted-names'

/** The line Amp and Hermes plugin files carry so Agent Loft knows they are its own. */
export const MANAGED_PLUGIN_MARKER = LOFT_AGENT_CONFIG_NAMES.managedPluginMarker

/** True for a file 1.8.0 or 1.7.x wrote; reinstalling rewrites a 1.7.x file with the new marker. */
export function hasManagedPluginMarker(content: string | null | undefined): boolean {
  return (
    typeof content === 'string' &&
    (content.includes(MANAGED_PLUGIN_MARKER) || content.includes(LEGACY_MANAGED_PLUGIN_MARKER))
  )
}
