import type { Store } from '../../persistence/loading-store/store'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import loftBundles from './loft-bundles.json'

/** Only non-authorizing choices move. Consents, host grants and storage are never inherited. */
export function migrateBundledPreferences(
  store: Pick<Store, 'getSettings' | 'updateSettings'>,
  legacyKey: string,
  pluginKey: string
): void {
  if (!loftBundles.some((pin) => pin.legacyKey === legacyKey && pin.pluginKey === pluginKey)) {
    return
  }
  const settings = store.getSettings()
  const updates: Partial<GlobalSettings> = {}
  const disabled = settings.disabledPlugins ?? []
  if (disabled.includes(legacyKey)) {
    updates.disabledPlugins = [
      ...new Set(disabled.map((id) => (id === legacyKey ? pluginKey : id)))
    ]
  }
  const prefix = `plugin:${legacyKey}/`
  const rename = (id?: string | null): `plugin:${string}` | undefined =>
    id?.startsWith(prefix) ? `plugin:${pluginKey}/${id.slice(prefix.length)}` : undefined
  for (const field of [
    'pluginAppTheme',
    'pluginAppThemeDark',
    'pluginAppThemeLight',
    'editorThemeDark',
    'editorThemeLight',
    'terminalThemeDark',
    'terminalThemeLight',
    'pluginIconTheme'
  ] as const) {
    const next = rename(settings[field])
    if (next) {
      updates[field] = next
    }
  }
  const palettes = settings.terminalPluginPalettes
  if (palettes?.some((item) => rename(item.id))) {
    updates.terminalPluginPalettes = palettes.map((item) => ({
      ...item,
      id: rename(item.id) ?? item.id
    }))
  }
  if (Object.keys(updates).length) {
    store.updateSettings(updates, { notifyListeners: true })
  }
}
