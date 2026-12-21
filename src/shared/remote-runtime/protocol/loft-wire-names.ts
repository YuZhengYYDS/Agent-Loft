import {
  LEGACY_WIRE_CAPABILITIES,
  LEGACY_WIRE_LOFTD_CODE_PREFIX,
  LEGACY_WIRE_RPC_METHODS,
  LEGACY_WIRE_SERVER_READY_TYPE
} from '../../legacy/orca-persisted-names'
import { withCurrentWireKeys, withLegacyRequestKeys } from '../../loft-property-keys'
import { LOFT_WIRE_NAMES_RUNTIME_CAPABILITY } from './loftd-runtime-capabilities'
import {
  currentJournalWireNames,
  legacyJournalWireNames
} from '../../agent-session/journal/agent-session-journal-wire-names'

// 1.8.0 renamed these wire names. A receiver accepts both; a sender picks by what its peer advertises.

export const LOFTD_CODE_PREFIX = 'loftd_'

const CURRENT_BY_LEGACY: ReadonlyMap<string, string> = new Map(
  [...Object.entries(LEGACY_WIRE_RPC_METHODS), ...Object.entries(LEGACY_WIRE_CAPABILITIES)].map(
    ([current, legacy]) => [legacy, current]
  )
)

/** The 1.8.0 name of a method or capability a 1.7.x peer sent; any other name unchanged. */
export function currentWireName(name: string): string {
  return CURRENT_BY_LEGACY.get(name) ?? name
}

export function currentWireNames(names: readonly string[]): string[] {
  return names.map(currentWireName)
}

export function peerUsesLoftWireNames(capabilities: readonly string[] | null | undefined): boolean {
  return capabilities?.includes(LOFT_WIRE_NAMES_RUNTIME_CAPABILITY) === true
}

export function hasLegacyWireMethod(method: string): boolean {
  return Object.hasOwn(LEGACY_WIRE_RPC_METHODS, method)
}

/** The name `method` has on a server advertising `capabilities` (its status.get). */
export function rpcMethodForPeer(
  method: string,
  capabilities: readonly string[] | null | undefined
): string {
  if (peerUsesLoftWireNames(capabilities) || !hasLegacyWireMethod(method)) {
    return method
  }
  return LEGACY_WIRE_RPC_METHODS[method]
}

/** True when a 1.7.x peer would need `params` renamed: they name a 1.8.0 journal item or carry a renamed key. */
export function hasLegacyWireParams(params: unknown, method?: string): boolean {
  return (
    legacyJournalWireNames(params) !== params || withLegacyRequestKeys(method, params) !== params
  )
}

/** `params` as a server advertising `capabilities` names them: a 1.7.x one knows `orca:` item ids and the old property keys. */
export function rpcParamsForPeer<T>(
  params: T,
  capabilities: readonly string[] | null | undefined,
  method?: string
): T {
  if (peerUsesLoftWireNames(capabilities)) {
    return params
  }
  const journal = legacyJournalWireNames(params)
  // An unread status keeps the 1.8.0 keys: a 1.8.0 server reads both, and a failed status read says nothing of the host.
  return capabilities ? withLegacyRequestKeys(method, journal) : journal
}

/** The name a 1.7.x peer knows `capability` by; the name itself when 1.8.0 did not rename it. */
export function legacyWireCapability(capability: string): string {
  return Object.hasOwn(LEGACY_WIRE_CAPABILITIES, capability)
    ? LEGACY_WIRE_CAPABILITIES[capability]
    : capability
}

/** Reads the capabilities out of a status.get result; null for anything else. */
export function statusCapabilities(status: unknown): readonly string[] | null {
  const capabilities =
    status && typeof status === 'object'
      ? (status as { capabilities?: unknown }).capabilities
      : undefined
  return Array.isArray(capabilities) ? capabilities : null
}

/** True when the peer advertises `capability` under its 1.8.0 name or the name a 1.7.x peer used. */
export function advertisesCapability(
  capabilities: Iterable<string> | null | undefined,
  capability: string
): boolean {
  if (!capabilities) {
    return false
  }
  const legacy = legacyWireCapability(capability)
  for (const advertised of capabilities) {
    if (advertised === capability || advertised === legacy) {
      return true
    }
  }
  return false
}

/** The 1.8.0 spelling of a code a 1.7.x server, CLI or host script sent. */
export function currentWireCode(code: string): string {
  return code.startsWith(LEGACY_WIRE_LOFTD_CODE_PREFIX)
    ? LOFTD_CODE_PREFIX + code.slice(LEGACY_WIRE_LOFTD_CODE_PREFIX.length)
    : code
}

const LEGACY_CODE_IN_TEXT = new RegExp(
  `(?<![A-Za-z0-9_])${LEGACY_WIRE_LOFTD_CODE_PREFIX}(?=[a-z])`,
  'gu'
)

/** Every 1.7.x code inside `text` (`loftd_migration_stage_failed:loftd_migration_…`) in its 1.8.0 spelling. */
export function currentWireText(text: string): string {
  return text.includes(LEGACY_WIRE_LOFTD_CODE_PREFIX)
    ? text.replace(LEGACY_CODE_IN_TEXT, LOFTD_CODE_PREFIX)
    : text
}

const CODE_KEYS: ReadonlySet<string> = new Set(['code', 'reason', 'errorCode'])

/** `value` with every code a 1.7.x peer put under a code key in its 1.8.0 spelling; untouched when none. */
function currentWireCodes(value: unknown): unknown {
  if (Array.isArray(value)) {
    const items = value.map(currentWireCodes)
    return items.some((item, index) => item !== value[index]) ? items : value
  }
  if (!value || typeof value !== 'object') {
    return value
  }
  let changed: Record<string, unknown> | null = null
  for (const [key, item] of Object.entries(value)) {
    const next =
      CODE_KEYS.has(key) && typeof item === 'string'
        ? currentWireText(item)
        : currentWireCodes(item)
    if (next !== item) {
      changed ??= { ...value }
      changed[key] = next
    }
  }
  return changed ?? value
}

/**
 * A reply from a 1.7.x peer in 1.8.0 names: an error reply's code and message, the keys 1.8.0 renamed
 * in any result, its journal item ids and frame provider, and the codes inside a renamed method's
 * result (migration blockers). Returned as is when `peerUsesLoftWireNames`: the peer's status
 * advertised runtime.loft-wire-names.v1.
 */
export function currentWireResponse<T extends { ok: boolean }>(
  response: T,
  method?: string,
  peerUsesLoftWireNames = false
): T {
  if (peerUsesLoftWireNames) {
    return response
  }
  if (response.ok) {
    const { result } = response as unknown as { result?: unknown }
    const keyed = currentJournalWireNames(withCurrentWireKeys(result))
    const current =
      method !== undefined && hasLegacyWireMethod(currentWireName(method))
        ? currentWireCodes(keyed)
        : keyed
    return current === result ? response : { ...response, result: current }
  }
  const { error } = response as unknown as { error?: { code?: unknown; message?: unknown } }
  if (
    !error ||
    typeof error.code !== 'string' ||
    typeof error.message !== 'string' ||
    (currentWireText(error.code) === error.code && currentWireText(error.message) === error.message)
  ) {
    return response
  }
  return {
    ...response,
    error: { ...error, code: currentWireText(error.code), message: currentWireText(error.message) }
  }
}

/** `type` of a server's readiness line once every reader accepts it (1.9.0 sends it). */
export const LOFT_SERVER_READY_TYPE = 'loft_server_ready'
/** 1.8.0 still prints the 1.7.x type: a 1.7.x `serve` supervisor reads its update candidate's line. */
export const SERVER_READY_SENT_TYPE = LEGACY_WIRE_SERVER_READY_TYPE
export const SERVER_READY_TYPES: readonly string[] = [
  LOFT_SERVER_READY_TYPE,
  LEGACY_WIRE_SERVER_READY_TYPE
]

export function isServerReadyType(type: unknown): boolean {
  return type === LOFT_SERVER_READY_TYPE || type === LEGACY_WIRE_SERVER_READY_TYPE
}
