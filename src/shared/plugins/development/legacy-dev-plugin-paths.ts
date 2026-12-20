import { normalizePluginIdList } from '../approval/plugin-consent-state'

/** Dev folders saved before 1.7.0, recorded once by the first 1.7.0 load: only these may keep agent-loft-plugin.json. */
export function legacyDevPluginPathsAtLoad(
  settings: { legacyDevPluginPaths?: unknown; devPluginPaths?: unknown } | undefined
): string[] {
  return normalizePluginIdList(
    Array.isArray(settings?.legacyDevPluginPaths)
      ? settings.legacyDevPluginPaths
      : settings?.devPluginPaths
  )
}
