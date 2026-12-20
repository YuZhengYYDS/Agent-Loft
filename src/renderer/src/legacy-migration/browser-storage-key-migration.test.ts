import { describe, expect, it } from 'vitest'
import * as frozen from '../../../shared/legacy/orca-persisted-names'
import * as current from '../../../shared/browser-storage/browser-storage-keys'
import {
  BROWSER_STORAGE_KEY_MIGRATION_ID,
  STORAGE_MIGRATIONS_MARKER_KEY,
  currentBrowserStorageKey,
  migrateBrowserStorageKeys
} from './browser-storage-key-migration'

class MemoryStorage implements Storage {
  readonly entries = new Map<string, string>()
  failRemoveOnce = false
  get length(): number {
    return this.entries.size
  }
  clear(): void {
    this.entries.clear()
  }
  getItem(key: string): string | null {
    return this.entries.get(key) ?? null
  }
  key(index: number): string | null {
    return [...this.entries.keys()][index] ?? null
  }
  removeItem(key: string): void {
    if (this.failRemoveOnce) {
      this.failRemoveOnce = false
      throw new Error('crash between write and remove')
    }
    this.entries.delete(key)
  }
  setItem(key: string, value: string): void {
    this.entries.set(key, value)
  }
}

function storageWith(entries: Record<string, string>): MemoryStorage {
  const storage = new MemoryStorage()
  for (const [key, value] of Object.entries(entries)) {
    storage.setItem(key, value)
  }
  return storage
}

describe('browser storage key migration', () => {
  it('maps every frozen storage key and prefix onto exactly the names the app reads now', () => {
    const legacy = Object.entries(frozen).filter(
      ([name, value]) =>
        typeof value === 'string' &&
        (name.startsWith('LEGACY_STORAGE_') || name.endsWith('_KEY_PREFIX'))
    )
    const mapped = legacy.map(([, value]) => currentBrowserStorageKey(value as string)).sort()
    const storageKeys = Object.entries(current).filter(([name]) => !name.startsWith('INDEXEDDB_'))
    expect(mapped).toEqual(storageKeys.map(([, value]) => value).sort())
    expect(legacy).toHaveLength(87)
  })

  it('moves plain and prefix keys, keeps their values and leaves other keys alone', () => {
    const storage = storageWith({
      'orca.quick-open-history.v1': '["a.ts"]',
      'orca:nativeChatComposerDraft:v1:session-1': '{"text":"draft"}',
      'orca:desktopStructuredAgentSessionOutbox:v1:s%2F2': '[{"id":"m1"}]',
      'orca-floating-terminal-panel-bounds-v1': '{"left":1}',
      'orca-unrelated-dash-key': 'kept',
      orcaish: 'kept',
      'loft.other': 'kept'
    })
    migrateBrowserStorageKeys(storage)
    expect(Object.fromEntries(storage.entries)).toEqual({
      'loft.quick-open-history.v1': '["a.ts"]',
      'loft:nativeChatComposerDraft:v1:session-1': '{"text":"draft"}',
      'loft:desktopStructuredAgentSessionOutbox:v1:s%2F2': '[{"id":"m1"}]',
      'loft-floating-terminal-panel-bounds-v1': '{"left":1}',
      'orca-unrelated-dash-key': 'kept',
      orcaish: 'kept',
      'loft.other': 'kept',
      [STORAGE_MIGRATIONS_MARKER_KEY]: JSON.stringify([BROWSER_STORAGE_KEY_MIGRATION_ID])
    })
  })

  it('runs once: a rerun after the marker changes nothing', () => {
    const storage = storageWith({ 'orca.bots.panelFolds': '{"a":true}' })
    migrateBrowserStorageKeys(storage)
    storage.setItem('orca.bots.panelFolds', 'written later')
    const before = new Map(storage.entries)
    migrateBrowserStorageKeys(storage)
    expect(storage.entries).toEqual(before)
  })

  it('keeps the new value when both names exist', () => {
    const storage = storageWith({
      'orca.csv.column-widths.v1': 'old',
      'loft.csv.column-widths.v1': 'new'
    })
    migrateBrowserStorageKeys(storage)
    expect(storage.getItem('loft.csv.column-widths.v1')).toBe('new')
    expect(storage.getItem('orca.csv.column-widths.v1')).toBeNull()
  })

  it('recovers from a crash between writing the new key and removing the old one', () => {
    const storage = storageWith({ 'orca:nativeChatComposerDraft:v1:x': 'draft' })
    storage.failRemoveOnce = true
    migrateBrowserStorageKeys(storage)
    expect(storage.getItem('loft:nativeChatComposerDraft:v1:x')).toBe('draft')
    expect(storage.getItem('orca:nativeChatComposerDraft:v1:x')).toBe('draft')
    expect(storage.getItem(STORAGE_MIGRATIONS_MARKER_KEY)).toBeNull()
    migrateBrowserStorageKeys(storage)
    expect(Object.fromEntries(storage.entries)).toEqual({
      'loft:nativeChatComposerDraft:v1:x': 'draft',
      [STORAGE_MIGRATIONS_MARKER_KEY]: JSON.stringify([BROWSER_STORAGE_KEY_MIGRATION_ID])
    })
  })
})
