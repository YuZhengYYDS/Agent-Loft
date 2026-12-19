import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import SyncDatabase from '../../sqlite/sync-database'
import {
  LEGACY_COPY_MARKER,
  migrateLegacyHomeFolderNames,
  migrateLegacyProfileFileNames,
  PROFILE_FOLDER_COPIES,
  PROFILE_ROOT_COPIES
} from './profile-file-renames'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})
function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'loft-profile-files-'))
  roots.push(root)
  return root
}

/** Every file under `dir` with its bytes and permission bits. */
function snapshot(dir: string): Record<string, string> {
  const files: Record<string, string> = {}
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name)
      files[path.slice(dir.length)] =
        `${(statSync(path).mode & 0o777).toString(8)} ${readFileSync(path, 'base64')}`
    }
  }
  return files
}

function seed170Profile(): { root: string; profile: string; before: Record<string, string> } {
  const root = makeRoot()
  const profile = join(root, 'profiles', 'local-default')
  mkdirSync(profile, { recursive: true })
  for (const [legacy] of PROFILE_ROOT_COPIES) {
    writeFileSync(join(root, legacy), legacy)
  }
  for (const [legacy] of PROFILE_FOLDER_COPIES) {
    writeFileSync(join(profile, legacy), legacy)
  }
  chmodSync(join(root, 'orca-e2ee-keypair.json'), 0o600)
  writeFileSync(join(root, 'orca-runtime.json'), '{"pid":1}')
  return { root, profile, before: snapshot(root) }
}

it('copies every 1.7.0 data file and leaves the old ones as they were', () => {
  const { root, profile, before } = seed170Profile()

  migrateLegacyProfileFileNames(root)

  for (const [legacy, current] of PROFILE_ROOT_COPIES) {
    expect(readFileSync(join(root, current), 'utf8')).toBe(legacy)
  }
  for (const [legacy, current] of PROFILE_FOLDER_COPIES) {
    expect(readFileSync(join(profile, current), 'utf8')).toBe(legacy)
  }
  expect(statSync(join(root, 'agent-loft-e2ee-keypair.json')).mode & 0o777).toBe(0o600)
  const after = snapshot(root)
  for (const [path, contents] of Object.entries(before)) {
    if (!path.endsWith('orca-runtime.json')) {
      expect(after[path]).toBe(contents)
    }
  }
  // Runtime metadata is rewritten by whichever version runs, so it still moves.
  expect(existsSync(join(root, 'orca-runtime.json'))).toBe(false)
  expect(readFileSync(join(root, 'agent-loft-runtime.json'), 'utf8')).toBe('{"pid":1}')
  expect(readdirSync(root).filter((name) => name.includes('.copying-'))).toEqual([])
})

it('copies once: a second run, or 1.7.0 data written later, changes nothing', () => {
  const { root, profile } = seed170Profile()
  migrateLegacyProfileFileNames(root)
  expect(existsSync(join(root, LEGACY_COPY_MARKER))).toBe(true)
  expect(existsSync(join(profile, LEGACY_COPY_MARKER))).toBe(true)
  const migrated = snapshot(root)

  migrateLegacyProfileFileNames(root)
  expect(snapshot(root)).toEqual(migrated)

  rmSync(join(profile, 'agent-loft-worktree-removals.json'))
  writeFileSync(join(root, 'orca-stats.json'), 'written by 1.7.0 after a rollback')
  migrateLegacyProfileFileNames(root)
  expect(readFileSync(join(root, 'agent-loft-stats.json'), 'utf8')).toBe('orca-stats.json')
  expect(existsSync(join(profile, 'agent-loft-worktree-removals.json'))).toBe(false)
})

it('never replaces a file that already has the new name', () => {
  const root = makeRoot()
  writeFileSync(join(root, 'orca-stats.json'), 'old')
  writeFileSync(join(root, 'agent-loft-stats.json'), 'new')
  migrateLegacyProfileFileNames(root)
  expect(readFileSync(join(root, 'agent-loft-stats.json'), 'utf8')).toBe('new')
  expect(readFileSync(join(root, 'orca-stats.json'), 'utf8')).toBe('old')
})

it('copies a database with its WAL, and 1.7.0 still reads the original after a rollback', () => {
  const root = makeRoot()
  const profile = join(root, 'profiles', 'p')
  mkdirSync(profile, { recursive: true })
  const keypair = JSON.stringify({ publicKeyB64: Buffer.alloc(32, 7).toString('base64') })
  writeFileSync(join(root, 'orca-e2ee-keypair.json'), keypair, { mode: 0o600 })
  writeFileSync(join(root, 'orca-profile-index.json'), '{"profiles":["local-default","work"]}')
  // Rows only in the WAL, as 1.7.0 leaves them when it stops without a checkpoint.
  const scratch = makeRoot()
  const live = new SyncDatabase(join(scratch, 'cache.db'))
  live.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0')
  live.exec("CREATE TABLE cache(key TEXT); INSERT INTO cache VALUES ('pr-42')")
  for (const suffix of ['', '-wal', '-shm']) {
    copyFileSync(join(scratch, `cache.db${suffix}`), join(profile, `orca-github-cache.db${suffix}`))
  }
  live.close()

  migrateLegacyProfileFileNames(root)

  const rows = (path: string): unknown[] => {
    const db = new SyncDatabase(path)
    try {
      return db.prepare('SELECT key FROM cache').all()
    } finally {
      db.close()
    }
  }
  expect(rows(join(profile, 'agent-loft-github-cache.db'))).toEqual([{ key: 'pr-42' }])

  // Rollback: 1.7.0 knows only the orca-* names, so it sees the profile without the new files.
  for (const dir of [root, profile]) {
    for (const name of readdirSync(dir)) {
      if (name.startsWith('agent-loft-') || name === LEGACY_COPY_MARKER) {
        rmSync(join(dir, name))
      }
    }
  }
  expect(rows(join(profile, 'orca-github-cache.db'))).toEqual([{ key: 'pr-42' }])
  expect(JSON.parse(readFileSync(join(root, 'orca-e2ee-keypair.json'), 'utf8'))).toEqual(
    JSON.parse(keypair)
  )
  expect(statSync(join(root, 'orca-e2ee-keypair.json')).mode & 0o777).toBe(0o600)
  expect(JSON.parse(readFileSync(join(root, 'orca-profile-index.json'), 'utf8')).profiles).toEqual([
    'local-default',
    'work'
  ])
})

it('copies the skill digest folder, keeps the old one, and keeps an existing new one', () => {
  const home = makeRoot()
  const digest = join(home, '.agents', '.orca-skill-digests', 'skill', 'a'.repeat(64))
  mkdirSync(digest, { recursive: true })
  writeFileSync(join(digest, 'file'), 'digest')
  migrateLegacyHomeFolderNames(home)
  expect(readdirSync(join(home, '.agents')).sort()).toEqual([
    '.agent-loft-skill-digests',
    '.orca-skill-digests'
  ])
  expect(
    readFileSync(
      join(home, '.agents', '.agent-loft-skill-digests', 'skill', 'a'.repeat(64), 'file'),
      'utf8'
    )
  ).toBe('digest')
  writeFileSync(join(digest, 'file'), 'changed')
  migrateLegacyHomeFolderNames(home)
  expect(
    readFileSync(
      join(home, '.agents', '.agent-loft-skill-digests', 'skill', 'a'.repeat(64), 'file'),
      'utf8'
    )
  ).toBe('digest')
})

it('removes copies a crashed start left for this run, but not a live process’s or unrelated files', () => {
  const { root, profile } = seed170Profile()
  const uuid = '0f8fad5b-d9cb-469f-a165-70867728950e'
  const dead = 2_147_483_646
  const abandoned = [
    join(profile, `agent-loft-github-cache.db.copying-${dead}-${uuid}`),
    join(profile, `agent-loft-github-cache.db-wal.copying-${dead}-${uuid}`),
    join(root, `agent-loft-devices.json.copying-${dead}-${uuid}`)
  ]
  const kept = [
    join(root, `agent-loft-stats.json.copying-${process.pid}-${uuid}`),
    join(root, `notes.json.copying-${dead}-${uuid}`)
  ]
  for (const path of [...abandoned, ...kept]) {
    writeFileSync(path, 'partial', { mode: 0o600 })
  }

  migrateLegacyProfileFileNames(root)

  expect(abandoned.filter((path) => existsSync(path))).toEqual([])
  expect(kept.filter((path) => existsSync(path))).toEqual(kept)
  expect(readFileSync(join(root, 'agent-loft-profile-index.json.bak'), 'utf8')).toBe(
    'orca-profile-index.json.bak'
  )
})
