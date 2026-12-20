import {
  INDEXEDDB_AI_VAULT_SESSION_LISTS,
  INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS,
  INDEXEDDB_WEB_DEVICE_KEYS
} from '../../../shared/browser-storage/browser-storage-keys'
import {
  LEGACY_INDEXEDDB_AI_VAULT_SESSION_LISTS,
  LEGACY_INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS,
  LEGACY_INDEXEDDB_WEB_DEVICE_KEYS
} from '../../../shared/legacy/orca-persisted-names'
import { readMigrationMarker, recordMigration } from './browser-storage-key-migration'

type CurrentIndexedDbName =
  | typeof INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS
  | typeof INDEXEDDB_AI_VAULT_SESSION_LISTS
  | typeof INDEXEDDB_WEB_DEVICE_KEYS

const LEGACY_NAMES: Record<CurrentIndexedDbName, string> = {
  [INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS]: LEGACY_INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS,
  [INDEXEDDB_AI_VAULT_SESSION_LISTS]: LEGACY_INDEXEDDB_AI_VAULT_SESSION_LISTS,
  [INDEXEDDB_WEB_DEVICE_KEYS]: LEGACY_INDEXEDDB_WEB_DEVICE_KEYS
}
const LOCK_NAME = 'loft.migrations.indexeddb'

export function indexedDbMigrationId(current: string): string {
  return `1.8.0/indexeddb/${current}`
}

type StoreCopy = {
  name: string
  keyPath: string | string[] | null
  autoIncrement: boolean
  indexes: { name: string; keyPath: string | string[]; unique: boolean; multiEntry: boolean }[]
  keys: IDBValidKey[]
  values: unknown[]
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB copy aborted'))
  })
}

/** Opens `name` only when it exists; aborting the creating upgrade leaves no database behind. */
function openExisting(factory: IDBFactory, name: string): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    let missing = false
    const request = factory.open(name)
    request.onupgradeneeded = (event) => {
      if (event.oldVersion === 0) {
        missing = true
        request.transaction?.abort()
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = (event) => {
      if (missing) {
        event.preventDefault()
        resolve(null)
      } else {
        reject(request.error)
      }
    }
    request.onblocked = () => reject(new Error(`${name} is blocked`))
  })
}

function deleteDatabase(factory: IDBFactory, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = factory.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error(`${name} is open elsewhere`))
  })
}

async function readStores(source: IDBDatabase): Promise<StoreCopy[]> {
  const names = [...source.objectStoreNames]
  if (names.length === 0) {
    return []
  }
  const transaction = source.transaction(names, 'readonly')
  const done = transactionDone(transaction)
  const stores = await Promise.all(
    names.map(async (name): Promise<StoreCopy> => {
      const store = transaction.objectStore(name)
      const [keys, values] = await Promise.all([
        requestResult(store.getAllKeys()),
        requestResult(store.getAll())
      ])
      const indexes = [...store.indexNames].map((indexName) => {
        const index = store.index(indexName)
        return {
          name: indexName,
          keyPath: index.keyPath,
          unique: index.unique,
          multiEntry: index.multiEntry
        }
      })
      return {
        name,
        keyPath: store.keyPath,
        autoIncrement: store.autoIncrement,
        indexes,
        keys,
        values
      }
    })
  )
  await done
  return stores
}

function createCopy(
  factory: IDBFactory,
  name: string,
  version: number,
  stores: StoreCopy[]
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(name, version)
    request.onupgradeneeded = () => {
      for (const store of stores) {
        const created = request.result.createObjectStore(store.name, {
          keyPath: store.keyPath,
          autoIncrement: store.autoIncrement
        })
        for (const index of store.indexes) {
          created.createIndex(index.name, index.keyPath, {
            unique: index.unique,
            multiEntry: index.multiEntry
          })
        }
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error(`${name} is blocked`))
  })
}

async function copyRecords(target: IDBDatabase, stores: StoreCopy[]): Promise<void> {
  if (stores.length === 0) {
    return
  }
  const names = stores.map((store) => store.name)
  const write = target.transaction(names, 'readwrite')
  const written = transactionDone(write)
  for (const store of stores) {
    const destination = write.objectStore(store.name)
    store.values.forEach((value, index) => {
      if (store.keyPath === null) {
        destination.put(value, store.keys[index])
      } else {
        destination.put(value)
      }
    })
  }
  await written
  const check = target.transaction(names, 'readonly')
  const counts = await Promise.all(
    names.map((name) => requestResult(check.objectStore(name).count()))
  )
  stores.forEach((store, index) => {
    if (counts[index] !== store.values.length) {
      throw new Error(
        `${target.name}/${store.name}: copied ${counts[index]} of ${store.values.length}`
      )
    }
  })
}

/**
 * Copies database `legacy` (every store, index and record, at its version) to `current`, checks
 * the counts, records the step in `marker`, then deletes `legacy`. A run cut short before the
 * marker leaves `legacy` whole, and the next run replaces the partial copy; after the marker only
 * the deletion is left. The app opens `current` only once this resolved.
 */
export async function migrateIndexedDb(
  factory: IDBFactory,
  legacy: string,
  current: string,
  marker: Storage
): Promise<void> {
  const id = indexedDbMigrationId(current)
  if (!readMigrationMarker(marker).includes(id)) {
    const source = await openExisting(factory, legacy)
    if (source) {
      try {
        const stores = await readStores(source)
        await deleteDatabase(factory, current)
        const target = await createCopy(factory, current, source.version, stores)
        try {
          await copyRecords(target, stores)
        } finally {
          target.close()
        }
      } finally {
        source.close()
      }
    }
    recordMigration(marker, id)
  }
  // Left for the next start when a window still holds it open.
  await deleteDatabase(factory, legacy).catch(() => {})
}

function withMigrationLock(run: () => Promise<void>): Promise<void> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  return locks ? locks.request(LOCK_NAME, run) : run()
}

const ready = new WeakMap<IDBFactory, Map<string, Promise<string>>>()

/**
 * The name to open this database under: `current` once its 1.7.x copy moved, or the 1.7.x name
 * for this session when the move failed, so nothing is written where a retry would replace it.
 */
export function migratedIndexedDbName(
  factory: IDBFactory,
  current: CurrentIndexedDbName
): Promise<string> {
  let names = ready.get(factory)
  if (!names) {
    names = new Map()
    ready.set(factory, names)
  }
  let name = names.get(current)
  if (!name) {
    const legacy = LEGACY_NAMES[current]
    name = (async () => {
      try {
        const marker = window.localStorage
        await withMigrationLock(() => migrateIndexedDb(factory, legacy, current, marker))
        return current
      } catch (error) {
        console.warn(`[storage] ${legacy} stays in use: its move to ${current} failed`, error)
        try {
          return readMigrationMarker(window.localStorage).includes(indexedDbMigrationId(current))
            ? current
            : legacy
        } catch {
          return legacy
        }
      }
    })()
    names.set(current, name)
  }
  return name
}
