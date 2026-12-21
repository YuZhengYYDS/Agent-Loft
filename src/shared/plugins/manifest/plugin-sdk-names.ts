import {
  LEGACY_PLUGIN_MANIFEST_FILE,
  LEGACY_PLUGIN_SDK_NAME
} from '../../legacy/orca-persisted-names'

/** Plugin SDK names since 1.8.0; the <=1.7.x names are refused with `oldPluginApiMessage`. */
export const PLUGIN_ENGINES_KEY = 'agent-loft'
export const PLUGIN_FRAME_GLOBAL = 'loft'
export const PLUGIN_MODULE = 'agent-loft'
/** A plugin folder's generated `types/`, `shots/` and `test/`; it ignores itself in Git. */
export const PLUGIN_DOT_DIR = '.agent-loft'

export const OLD_PLUGIN_API_PREFIX = 'This plugin uses the old plugin API'

export function oldPluginApiMessage(oldName: string, newName: string): string {
  return `${OLD_PLUGIN_API_PREFIX} (${oldName}); update it to ${newName}`
}

export const OLD_PLUGIN_ENGINES_MESSAGE = oldPluginApiMessage(
  `engines.${LEGACY_PLUGIN_SDK_NAME}`,
  `engines["${PLUGIN_ENGINES_KEY}"]`
)

export const OLD_PLUGIN_MANIFEST_FILE_MESSAGE = oldPluginApiMessage(
  LEGACY_PLUGIN_MANIFEST_FILE,
  'agent-loft-plugin.json'
)

export const OLD_PLUGIN_FRAME_GLOBAL_MESSAGE = oldPluginApiMessage(
  `window.${LEGACY_PLUGIN_SDK_NAME}`,
  `window.${PLUGIN_FRAME_GLOBAL}`
)

export const OLD_PLUGIN_ENVELOPE_MESSAGE = oldPluginApiMessage(
  `message { ${LEGACY_PLUGIN_SDK_NAME}: 1 }`,
  `window.${PLUGIN_FRAME_GLOBAL}, which sends { ${PLUGIN_FRAME_GLOBAL}: 1 }`
)

/** A frame posted the <=1.7.x envelope key itself instead of going through `window.loft`. */
export function usesOldPluginEnvelope(data: unknown): boolean {
  return (
    isRecord(data) &&
    Object.hasOwn(data, LEGACY_PLUGIN_SDK_NAME) &&
    !Object.hasOwn(data, PLUGIN_FRAME_GLOBAL)
  )
}

/** The reply an old frame can read: the same message under its own envelope key. */
export function inOldPluginEnvelope<T extends { loft: number }>(
  message: T
): Record<string, unknown> {
  const { loft, ...rest } = message
  return { [LEGACY_PLUGIN_SDK_NAME]: loft, ...rest }
}

export const isPluginModuleSpecifier = (specifier: string): boolean =>
  specifier === PLUGIN_MODULE || specifier.startsWith(`${PLUGIN_MODULE}/`)

export const isOldPluginModuleSpecifier = (specifier: string): boolean =>
  specifier === LEGACY_PLUGIN_SDK_NAME || specifier.startsWith(`${LEGACY_PLUGIN_SDK_NAME}/`)

/** `orca/testing` → `agent-loft/testing`. */
export function oldPluginModuleMessage(specifier: string): string {
  return oldPluginApiMessage(
    `import "${specifier}"`,
    `import "${PLUGIN_MODULE}${specifier.slice(LEGACY_PLUGIN_SDK_NAME.length)}"`
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The manifest declares only the old engines key. */
export function usesOnlyOldPluginEngines(raw: unknown): boolean {
  return (
    isRecord(raw) &&
    isRecord(raw.engines) &&
    Object.hasOwn(raw.engines, LEGACY_PLUGIN_SDK_NAME) &&
    !Object.hasOwn(raw.engines, PLUGIN_ENGINES_KEY)
  )
}

/** A manifest with both keys uses the new one; the old key is dropped before the strict schema. */
export function withoutOldPluginEngines(raw: unknown): unknown {
  if (
    !isRecord(raw) ||
    !isRecord(raw.engines) ||
    !Object.hasOwn(raw.engines, PLUGIN_ENGINES_KEY) ||
    !Object.hasOwn(raw.engines, LEGACY_PLUGIN_SDK_NAME)
  ) {
    return raw
  }
  const { [LEGACY_PLUGIN_SDK_NAME]: _old, ...engines } = raw.engines
  return { ...raw, engines }
}
