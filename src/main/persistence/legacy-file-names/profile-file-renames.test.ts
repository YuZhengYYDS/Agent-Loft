import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import {
  migrateLegacyHomeFolderNames,
  migrateLegacyProfileFileNames,
  PROFILE_FOLDER_RENAMES,
  PROFILE_ROOT_RENAMES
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
function write(path: string, text: string, mtimeSeconds: number): void {
  writeFileSync(path, text)
  utimesSync(path, mtimeSeconds, mtimeSeconds)
}

it('moves every 1.7.0 profile file to its agent-loft name and keeps no orca name', () => {
  const root = makeRoot()
  const profile = join(root, 'profiles', 'local-default')
  mkdirSync(profile, { recursive: true })
  for (const [legacy] of PROFILE_ROOT_RENAMES) {
    write(join(root, legacy), legacy, 1000)
  }
  for (const [legacy] of PROFILE_FOLDER_RENAMES) {
    write(join(profile, legacy), legacy, 1000)
  }
  write(join(profile, 'orca-github-cache.db-wal'), 'wal', 1000)
  writeFileSync(join(root, 'orca-data.json'), '{}')

  migrateLegacyProfileFileNames(root)
  migrateLegacyProfileFileNames(root)

  for (const [legacy, current] of PROFILE_ROOT_RENAMES) {
    expect(readFileSync(join(root, current), 'utf8')).toBe(legacy)
  }
  for (const [legacy, current] of PROFILE_FOLDER_RENAMES) {
    expect(readFileSync(join(profile, current), 'utf8')).toBe(legacy)
  }
  expect(readFileSync(join(profile, 'agent-loft-github-cache.db-wal'), 'utf8')).toBe('wal')
  expect(readdirSync(root).filter((name) => name.includes('orca'))).toEqual(['orca-data.json'])
  expect(readdirSync(profile).filter((name) => name.includes('orca'))).toEqual([])
  expect(PROFILE_ROOT_RENAMES.flat().filter((n) => n.includes('orcad.lock'))).toEqual([])
})

it('keeps the newer copy when both names exist, moving a database with its own WAL', () => {
  const root = makeRoot()
  const profile = join(root, 'profiles', 'p')
  mkdirSync(profile, { recursive: true })
  write(join(root, 'orca-stats.json'), 'old', 1000)
  write(join(root, 'agent-loft-stats.json'), 'new', 2000)
  write(join(profile, 'orca-github-cache.db'), 'downgraded', 3000)
  write(join(profile, 'orca-github-cache.db-wal'), 'downgraded-wal', 3000)
  write(join(profile, 'agent-loft-github-cache.db'), 'current', 2000)
  write(join(profile, 'agent-loft-github-cache.db-shm'), 'current-shm', 2000)

  migrateLegacyProfileFileNames(root)

  expect(readFileSync(join(root, 'agent-loft-stats.json'), 'utf8')).toBe('new')
  expect(readdirSync(profile).sort()).toEqual([
    'agent-loft-github-cache.db',
    'agent-loft-github-cache.db-wal'
  ])
  expect(readFileSync(join(profile, 'agent-loft-github-cache.db'), 'utf8')).toBe('downgraded')
  expect(readdirSync(root).filter((name) => name.includes('orca'))).toEqual([])
})

it('moves the skill digest folder unless the new one already exists', () => {
  const home = makeRoot()
  mkdirSync(join(home, '.agents', '.orca-skill-digests', 'skill', 'a'.repeat(64)), {
    recursive: true
  })
  migrateLegacyHomeFolderNames(home)
  expect(readdirSync(join(home, '.agents'))).toEqual(['.agent-loft-skill-digests'])
  expect(readdirSync(join(home, '.agents', '.agent-loft-skill-digests', 'skill'))).toEqual([
    'a'.repeat(64)
  ])
  mkdirSync(join(home, '.agents', '.orca-skill-digests'))
  migrateLegacyHomeFolderNames(home)
  expect(readdirSync(join(home, '.agents')).sort()).toEqual([
    '.agent-loft-skill-digests',
    '.orca-skill-digests'
  ])
})
