import { LEGACY_RUNTIME_RPC_FEATURE_INTERACTION_SOURCE_KEY } from '../../legacy/orca-persisted-names'

export const LOFT_RUNTIME_RPC_FEATURE_INTERACTION_SOURCE_KEY = '__loftFeatureInteractionSource'

export const LOFT_RUNTIME_RPC_BROWSER_UI_SOURCE = 'browser-pane-ui'

// Remove in 1.9.0: send and read both keys while a peer may be 1.7.x.
const FEATURE_INTERACTION_SOURCE_KEYS = [
  LOFT_RUNTIME_RPC_FEATURE_INTERACTION_SOURCE_KEY,
  LEGACY_RUNTIME_RPC_FEATURE_INTERACTION_SOURCE_KEY
]

export function withBrowserPaneUiRuntimeRpcSource(value: unknown): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return browserUiSourceFields()
  }
  return { ...value, ...browserUiSourceFields() }
}

function browserUiSourceFields(): Record<string, string> {
  return Object.fromEntries(
    FEATURE_INTERACTION_SOURCE_KEYS.map((key) => [key, LOFT_RUNTIME_RPC_BROWSER_UI_SOURCE])
  )
}

export function isBrowserPaneUiRuntimeRpcParams(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    FEATURE_INTERACTION_SOURCE_KEYS.some(
      (key) => (value as Record<string, unknown>)[key] === LOFT_RUNTIME_RPC_BROWSER_UI_SOURCE
    )
  )
}
