import {
  LEGACY_EPHEMERAL_VM_CHECKOUT_MODE,
  LEGACY_SETTINGS_KEYS
} from '../legacy/orca-persisted-names'
import { LOFT_STORED_VALUES } from '../loft-persisted-names'

const [, , , LEGACY_CREATED_AT, LEGACY_CREATION_SOURCE, LEGACY_CREATION_LAYOUT] =
  LEGACY_SETTINGS_KEYS

/** Worktree metadata keys Agent Loft <=1.7.x stamped, and their 1.8.0 names. */
const META_RENAMES: readonly (readonly [string, string])[] = [
  [LEGACY_CREATED_AT, 'loftCreatedAt'],
  [LEGACY_CREATION_SOURCE, 'loftCreationSource'],
  [LEGACY_CREATION_LAYOUT, 'loftCreationWorkspaceLayout']
]

const CHECKOUT_MODE = 'ephemeralVmCheckoutMode'

/** The metadata under its 1.8.0 keys and values: the same object when it has none of the old ones. */
export function currentWorktreeMetaNames<T>(meta: T): T {
  if (typeof meta !== 'object' || meta === null || Array.isArray(meta)) {
    return meta
  }
  const record = meta as Record<string, unknown>
  const legacyMode = record[CHECKOUT_MODE] === LEGACY_EPHEMERAL_VM_CHECKOUT_MODE
  if (!legacyMode && !META_RENAMES.some(([legacy]) => Object.hasOwn(record, legacy))) {
    return meta
  }
  const next: Record<string, unknown> = { ...record }
  if (legacyMode) {
    next[CHECKOUT_MODE] = LOFT_STORED_VALUES.ephemeralVmCheckoutMode
  }
  for (const [legacy, current] of META_RENAMES) {
    if (Object.hasOwn(next, legacy)) {
      if (!Object.hasOwn(next, current)) {
        next[current] = next[legacy]
      }
      delete next[legacy]
    }
  }
  return next as T
}
