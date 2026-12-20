import type { PersistedState } from '../../../../shared/loft-profiles/persisted-state-types'
import {
  CURRENT_BY_LEGACY_PROFILE_DOMAIN,
  withCurrentPersistedKeys
} from '../../../../shared/loft-property-keys'

// The 1.8.0/property-keys step leaves split domains (stored in parts) and whole-state imports to
// load: a 1.7.x key here is read as its 1.8.0 name and the next save writes that name.
const SPLIT_DOMAINS_WITH_RENAMED_KEYS = ['worktreeMeta', 'worktreeMetaByIdentity'] as const

export function withCurrentLoadedPropertyKeys(
  loaded: PersistedState,
  markNeedsSave: () => void
): PersistedState {
  const state = loaded as unknown as Record<string, unknown>
  let next: Record<string, unknown> | null = null
  for (const [legacy, current] of CURRENT_BY_LEGACY_PROFILE_DOMAIN) {
    if (Object.hasOwn(state, legacy)) {
      next ??= { ...state }
      if (!Object.hasOwn(state, current)) {
        next[current] = state[legacy]
      }
      delete next[legacy]
    }
  }
  for (const domain of SPLIT_DOMAINS_WITH_RENAMED_KEYS) {
    const value = state[domain]
    const current = withCurrentPersistedKeys(value)
    if (current !== value) {
      next ??= { ...state }
      next[domain] = current
    }
  }
  if (!next) {
    return loaded
  }
  markNeedsSave()
  return next as unknown as PersistedState
}
