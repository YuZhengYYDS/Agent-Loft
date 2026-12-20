import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import SyncDatabase from '../../sqlite/sync-database'
import {
  LEGACY_IDENTITY_SESSION_COLUMN,
  LEGACY_IDENTITY_SESSION_INDEX
} from '../../../shared/legacy/orca-persisted-names'
import { AgentIdentityStore } from './agent-identity-worker-entry'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

const ID = '6b0f3c2e-4d4a-4f7e-9a51-0c1d2e3f4a5b'
const KEY = {
  executionHost: 'local',
  wslDistro: '',
  agent: 'claude',
  providerSessionId: 'provider-1',
  locator: '/repo'
}

it('keeps every id a 1.7.x identities file minted when it renames the column', () => {
  const dir = mkdtempSync(join(tmpdir(), 'loft-identities-'))
  dirs.push(dir)
  const path = join(dir, 'agent-identities.db')
  const legacy = new SyncDatabase(path)
  const column = LEGACY_IDENTITY_SESSION_COLUMN
  legacy.exec(`CREATE TABLE identities(${column} TEXT PRIMARY KEY, agent TEXT NOT NULL, created_at INTEGER NOT NULL);
    CREATE TABLE provider_links(execution_host TEXT NOT NULL, wsl_distro TEXT NOT NULL, agent TEXT NOT NULL,
      provider_session_id TEXT NOT NULL, locator TEXT NOT NULL,
      ${column} TEXT NOT NULL REFERENCES identities(${column}),
      UNIQUE(execution_host, wsl_distro, agent, provider_session_id, locator));
    CREATE INDEX ${LEGACY_IDENTITY_SESSION_INDEX} ON provider_links(${column});
    PRAGMA user_version = 1;`)
  legacy.prepare('INSERT INTO identities VALUES (?, ?, ?)').run(ID, 'claude', 1)
  legacy
    .prepare('INSERT INTO provider_links VALUES (?, ?, ?, ?, ?, ?)')
    .run(KEY.executionHost, KEY.wslDistro, KEY.agent, KEY.providerSessionId, KEY.locator, ID)
  legacy.close()

  const store = new AgentIdentityStore(path)
  try {
    expect(store.readOnly).toBe(false)
    expect(store.lookup(KEY)).toBe(ID)
    expect(store.identify(KEY)).toBe(ID)
    expect(store.has(ID)).toBe(true)
    expect(store.providerKeyOf(ID)).toEqual(KEY)
    expect(store.idsOfProviderSession(KEY.providerSessionId)).toEqual([ID])
    expect(store.db.pragma('user_version', { simple: true })).toBe(2)
    expect(store.db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    const indexes = store.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = ?")
      .all(LEGACY_IDENTITY_SESSION_INDEX)
    expect(indexes).toEqual([])
  } finally {
    store.close()
  }
})
