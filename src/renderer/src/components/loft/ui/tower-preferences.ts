// Profile-scoped renderer preferences for Living Pixel Tower animations.
// Mirrors use-bot-panel-fold.ts: single JSON key in window.localStorage with cross-window sync.
import { useCallback, useSyncExternalStore } from 'react'

const STORAGE_TOWER_PREFERENCES_V1 = 'loft.tower.preferences.v1'

export type TowerPreferences = {
  paused: boolean
  eventAnimations: boolean
}

const DEFAULT_PREFERENCES: TowerPreferences = {
  paused: false,
  eventAnimations: true
}

let cached: TowerPreferences | null = null
const listeners = new Set<() => void>()

function parsePreferences(raw: string | null): TowerPreferences {
  if (!raw) {
    return DEFAULT_PREFERENCES
  }
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return DEFAULT_PREFERENCES
    }
    const pausedValue: unknown = Reflect.get(parsed, 'paused')
    const eventAnimationsValue: unknown = Reflect.get(parsed, 'eventAnimations')
    return {
      paused: typeof pausedValue === 'boolean' ? pausedValue : DEFAULT_PREFERENCES.paused,
      eventAnimations:
        typeof eventAnimationsValue === 'boolean'
          ? eventAnimationsValue
          : DEFAULT_PREFERENCES.eventAnimations
    }
  } catch {
    return DEFAULT_PREFERENCES
  }
}

function readStorage(): TowerPreferences {
  if (typeof window === 'undefined') {
    return DEFAULT_PREFERENCES
  }
  try {
    return parsePreferences(window.localStorage.getItem(STORAGE_TOWER_PREFERENCES_V1))
  } catch {
    return DEFAULT_PREFERENCES
  }
}

function getSnapshot(): TowerPreferences {
  cached ??= readStorage()
  return cached
}

function emit(next: TowerPreferences): void {
  const prev = cached
  if (prev && prev.paused === next.paused && prev.eventAnimations === next.eventAnimations) {
    return
  }
  cached = next
  for (const listener of listeners) {
    listener()
  }
}

function writePreferences(patch: Partial<TowerPreferences>): void {
  const base = readStorage()
  const next: TowerPreferences = {
    paused: patch.paused ?? base.paused,
    eventAnimations: patch.eventAnimations ?? base.eventAnimations
  }
  try {
    window.localStorage.setItem(STORAGE_TOWER_PREFERENCES_V1, JSON.stringify(next))
  } catch {
    // Storage may be unavailable in private/sandboxed views; keep in-memory state.
  }
  emit(next)
}

function onStorage(event: StorageEvent): void {
  if (event.key !== STORAGE_TOWER_PREFERENCES_V1 && event.key !== null) {
    return
  }
  emit(readStorage())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (listeners.size === 1 && typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
    emit(readStorage())
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage)
      cached = null
    }
  }
}

/** Reset module cache between unit tests. */
export function resetTowerPreferencesCacheForTests(): void {
  cached = null
}

export function useTowerPreferences(): {
  paused: boolean
  eventAnimations: boolean
  setPaused: (paused: boolean) => void
  setEventAnimations: (enabled: boolean) => void
} {
  const prefs = useSyncExternalStore(subscribe, getSnapshot, () => DEFAULT_PREFERENCES)
  const setPaused = useCallback((paused: boolean) => writePreferences({ paused }), [])
  const setEventAnimations = useCallback(
    (eventAnimations: boolean) => writePreferences({ eventAnimations }),
    []
  )
  return {
    paused: prefs.paused,
    eventAnimations: prefs.eventAnimations,
    setPaused,
    setEventAnimations
  }
}
