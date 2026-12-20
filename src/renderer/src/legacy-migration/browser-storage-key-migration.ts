import {
  LEGACY_STORAGE_DEBUG_SHOW_SIGNOUT_CARD,
  LEGACY_STORAGE_FLOATING_TERMINAL_PANEL_BOUNDS_V1,
  LEGACY_STORAGE_FLOATING_TERMINAL_PANEL_VIEW_STATE_V1,
  LEGACY_STORAGE_FLOATING_TERMINAL_TRIGGER_POSITION_V2
} from '../../../shared/legacy/orca-persisted-names'

/** Step id recorded in each storage area's marker once its 1.7.x keys moved. */
export const BROWSER_STORAGE_KEY_MIGRATION_ID = '1.8.0/browser-storage-keys'
export const STORAGE_MIGRATIONS_MARKER_KEY = 'loft.migrations.v1'

// 1.7.x names began with `orca.` or `orca:` (plain keys, and prefix keys that end in an id); these
// four used `orca-`. Plugin frames have their own origins, so every such key here is the app's.
const LEGACY_DASH_KEYS: ReadonlySet<string> = new Set([
  LEGACY_STORAGE_DEBUG_SHOW_SIGNOUT_CARD,
  LEGACY_STORAGE_FLOATING_TERMINAL_PANEL_BOUNDS_V1,
  LEGACY_STORAGE_FLOATING_TERMINAL_PANEL_VIEW_STATE_V1,
  LEGACY_STORAGE_FLOATING_TERMINAL_TRIGGER_POSITION_V2
])
const LEGACY_STEM = 'orca'
const NEW_STEM = 'loft'

/** The 1.8.0 name of a key 1.7.x wrote, or null when the key is not one of them. */
export function currentBrowserStorageKey(key: string): string | null {
  const separator = key.charAt(LEGACY_STEM.length)
  if (!key.startsWith(LEGACY_STEM) || key.length <= LEGACY_STEM.length + 1) {
    return null
  }
  if (separator === '.' || separator === ':' || LEGACY_DASH_KEYS.has(key)) {
    return NEW_STEM + key.slice(LEGACY_STEM.length)
  }
  return null
}

/** Step ids already recorded in this storage area's marker. */
export function readMigrationMarker(storage: Storage): string[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_MIGRATIONS_MARKER_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Appends `id` to the marker, re-read first so a step another window recorded stays. */
export function recordMigration(storage: Storage, id: string): void {
  const done = readMigrationMarker(storage)
  if (!done.includes(id)) {
    storage.setItem(STORAGE_MIGRATIONS_MARKER_KEY, JSON.stringify([...done, id]))
  }
}

/**
 * Moves every 1.7.x key in `storage` to its 1.8.0 name, then records the step in the marker.
 * Each key is written under its new name before the old one is removed, so a crash in between
 * leaves both and the next run keeps the new value. A key that fails to copy (quota) stays under
 * its old name and the marker is not written, so the next start retries it.
 */
export function migrateBrowserStorageKeys(storage: Storage): void {
  if (readMigrationMarker(storage).includes(BROWSER_STORAGE_KEY_MIGRATION_ID)) {
    return
  }
  const keys: string[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (key !== null) {
      keys.push(key)
    }
  }
  let complete = true
  for (const key of keys) {
    const next = currentBrowserStorageKey(key)
    const value = next === null ? null : storage.getItem(key)
    if (next === null || value === null) {
      continue
    }
    try {
      if (storage.getItem(next) === null) {
        storage.setItem(next, value)
      }
      storage.removeItem(key)
    } catch (error) {
      complete = false
      console.warn(`[storage] could not move ${key} to ${next}`, error)
    }
  }
  if (complete) {
    recordMigration(storage, BROWSER_STORAGE_KEY_MIGRATION_ID)
  }
}

/** Both storage areas of this page's origin; a page without storage access skips them. */
export function migrateWindowBrowserStorageKeys(target: Window): void {
  for (const area of ['localStorage', 'sessionStorage'] as const) {
    try {
      migrateBrowserStorageKeys(target[area])
    } catch (error) {
      console.warn(`[storage] ${area} key migration skipped`, error)
    }
  }
}
