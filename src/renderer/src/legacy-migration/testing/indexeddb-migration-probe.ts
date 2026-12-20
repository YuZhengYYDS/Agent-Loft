// Runs in a real Chromium page (src/main/legacy-migration/testing/) and reports each case.
import {
  INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS,
  INDEXEDDB_WEB_DEVICE_KEYS
} from '../../../../shared/browser-storage/browser-storage-keys'
import {
  LEGACY_INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS,
  LEGACY_INDEXEDDB_WEB_DEVICE_KEYS
} from '../../../../shared/legacy/orca-persisted-names'
import { migratedIndexedDbName, migrateIndexedDb } from '../indexeddb-name-migration'

type Dump = Record<string, { keyPath: unknown; indexes: string[]; records: [unknown, unknown][] }>

const LEGACY = LEGACY_INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS
const CURRENT = INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function open(
  name: string,
  version: number,
  upgrade?: (db: IDBDatabase) => void
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version)
    req.onupgradeneeded = () => upgrade?.(req.result)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function put(db: IDBDatabase, store: string, records: [IDBValidKey | null, unknown][]) {
  const tx = db.transaction(store, 'readwrite')
  for (const [key, value] of records) {
    if (key === null) {
      tx.objectStore(store).put(value)
    } else {
      tx.objectStore(store).put(value, key)
    }
  }
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
  })
}

async function names(): Promise<string[]> {
  return (await indexedDB.databases()).map((db) => db.name ?? '').sort()
}

async function dump(name: string): Promise<Dump | null> {
  const info = (await indexedDB.databases()).find((d) => d.name === name)
  if (!info?.version) {
    return null
  }
  const db = await open(name, info.version)
  const out: Dump = {}
  for (const storeName of db.objectStoreNames) {
    const store = db.transaction(storeName, 'readonly').objectStore(storeName)
    const [keys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())])
    out[storeName] = {
      keyPath: store.keyPath,
      indexes: [...store.indexNames],
      records: keys.map((key, index) => [key, values[index]])
    }
  }
  db.close()
  return out
}

function remove(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(name)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
}

async function reset(): Promise<void> {
  for (const name of await names()) {
    await remove(name)
  }
  localStorage.clear()
}

async function seedDrafts(): Promise<void> {
  const db = await open(LEGACY, 3, (created) => {
    created.createObjectStore('drafts')
    created
      .createObjectStore('ordered', { keyPath: 'id' })
      .createIndex('byAt', 'at', { unique: false })
  })
  await put(db, 'drafts', [
    ['scope-a', { text: 'first draft' }],
    ['scope-b', { text: 'second draft', attachments: [1, 2] }]
  ])
  await put(db, 'ordered', [[null, { id: 'x', at: 2 }]])
  db.close()
}

async function cases(): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {}

  await reset()
  await seedDrafts()
  const before = await dump(LEGACY)
  await migrateIndexedDb(indexedDB, LEGACY, CURRENT, localStorage)
  result.copy = {
    sameContent: JSON.stringify(await dump(CURRENT)) === JSON.stringify(before),
    version: (await indexedDB.databases()).find((d) => d.name === CURRENT)?.version,
    databases: await names(),
    marker: localStorage.getItem('loft.migrations.v1')
  }

  const db = await open(CURRENT, 3)
  await put(db, 'drafts', [['scope-c', { text: 'written after the move' }]])
  db.close()
  const afterWrite = await dump(CURRENT)
  await migrateIndexedDb(indexedDB, LEGACY, CURRENT, localStorage)
  result.rerun = { unchanged: JSON.stringify(await dump(CURRENT)) === JSON.stringify(afterWrite) }

  await reset()
  await seedDrafts()
  const partial = await open(CURRENT, 3, (created) => created.createObjectStore('drafts'))
  await put(partial, 'drafts', [['scope-a', { text: 'half copied' }]])
  partial.close()
  await migrateIndexedDb(indexedDB, LEGACY, CURRENT, localStorage)
  const copied = JSON.stringify(await dump(CURRENT))
  await reset()
  await seedDrafts()
  result.crashDuringCopy = { replacedPartialCopy: copied === JSON.stringify(await dump(LEGACY)) }

  await reset()
  await seedDrafts()
  await migrateIndexedDb(indexedDB, LEGACY, CURRENT, localStorage)
  const moved = await dump(CURRENT)
  await seedDrafts()
  await migrateIndexedDb(indexedDB, LEGACY, CURRENT, localStorage)
  result.crashBeforeOldRemoved = {
    keptNew: JSON.stringify(await dump(CURRENT)) === JSON.stringify(moved),
    databases: await names()
  }

  await reset()
  await migrateIndexedDb(indexedDB, LEGACY, CURRENT, localStorage)
  result.nothingToMove = {
    databases: await names(),
    marker: localStorage.getItem('loft.migrations.v1')
  }

  await reset()
  const keys = await open(LEGACY_INDEXEDDB_WEB_DEVICE_KEYS, 1, (created) =>
    created.createObjectStore('keys', { keyPath: 'id' })
  )
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign'
  ])
  await put(keys, 'keys', [
    [null, { id: 'host|env', privateKey: pair.privateKey, state: 'active' }]
  ])
  keys.close()
  const opened = await migratedIndexedDbName(indexedDB, INDEXEDDB_WEB_DEVICE_KEYS)
  const moved2 = await open(INDEXEDDB_WEB_DEVICE_KEYS, 1)
  const record = await request(moved2.transaction('keys').objectStore('keys').get('host|env'))
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    record.privateKey,
    new Uint8Array([1, 2, 3])
  )
  moved2.close()
  result.deviceKeys = {
    opened,
    databases: await names(),
    canSign: signature.byteLength > 0,
    extractable: record.privateKey.extractable,
    marker: localStorage.getItem('loft.migrations.v1')
  }

  return result
}

cases().then(
  (result) => {
    Object.assign(window, { __probeResult: result })
  },
  (error: unknown) => {
    Object.assign(window, {
      __probeResult: { error: String(error instanceof Error ? error.stack : error) }
    })
  }
)
