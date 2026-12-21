import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_ARTIFACT_CACHE_DIR,
  LEGACY_DAEMON_HELD_FENCE_TOKENS_FILE,
  LEGACY_DATA_FILE,
  LEGACY_DOT_DIR,
  LEGACY_GITHUB_CACHE_DB_FILE,
  LEGACY_HISTORY_CLEANUP_STAMP_FILE,
  LEGACY_LOFTD_MIGRATION_BLOBS_DIR,
  LEGACY_LOFTD_MIGRATION_STAGING_DIR,
  LEGACY_MUSE_USAGE_FILE,
  LEGACY_PROFILE_MERGE_SUFFIX,
  LEGACY_SKILL_DIGESTS_FOLDER,
  LEGACY_STATS_FILE
} from '../../shared/legacy/orca-persisted-names'
import { HOME_STEPS, type HomeMigrationContext } from './home-folder-steps'
import { moveLegacyDatabase } from './legacy-moves'
import { PROFILE_STEPS, type ProfileMigrationContext } from './profile-file-steps'
import { adoptWorkspaceEntry } from './workspace-folder-moves'

const SQLITE = Buffer.concat([Buffer.from('SQLite format 3\0'), Buffer.alloc(84)])
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'loft-file-steps-'))
  roots.push(root)
  return root
}

function write(path: string, content: string | Buffer): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

const read = (path: string): string => readFileSync(path, 'utf8')

function runProfileSteps(root: string): string[] {
  const logs: string[] = []
  const context: ProfileMigrationContext = { root, log: (message) => void logs.push(message) }
  for (const step of PROFILE_STEPS) {
    expect(step.run(context)).toEqual({ status: 'done' })
  }
  return logs
}

function runHomeSteps(homeDir: string): void {
  const context: HomeMigrationContext = {
    root: join(homeDir, '.agent-loft'),
    homeDir,
    log: () => {}
  }
  for (const step of HOME_STEPS) {
    expect(step.run(context)).toEqual({ status: 'done' })
  }
}

describe('1.8.0/profile-files', () => {
  it('moves old names in the root and in each profile folder; a rerun changes nothing', () => {
    const root = tempRoot()
    write(join(root, LEGACY_MUSE_USAGE_FILE), '{"muse":1}')
    write(join(root, 'profiles', 'work', LEGACY_STATS_FILE), '{"stats":2}')
    write(join(root, 'profiles', 'work', LEGACY_DAEMON_HELD_FENCE_TOKENS_FILE), '[]')
    write(
      join(root, LEGACY_LOFTD_MIGRATION_BLOBS_DIR, LEGACY_LOFTD_MIGRATION_STAGING_DIR, 'm1', 'b'),
      'blob'
    )
    write(join(root, LEGACY_GITHUB_CACHE_DB_FILE), SQLITE)
    write(join(root, `${LEGACY_GITHUB_CACHE_DB_FILE}-wal`), 'wal')
    write(join(root, LEGACY_ARTIFACT_CACHE_DIR, 'linux-x64', 'slot-1', 'loftd.js'), 'slot')

    runProfileSteps(root)
    const after = readdirSync(root).sort()
    runProfileSteps(root)

    expect(readdirSync(root).sort()).toEqual(after)
    expect(after).toEqual([
      'agent-loft-github-cache.db',
      'agent-loft-github-cache.db-wal',
      'agent-loft-muse-usage.json',
      'loftd-migration-blobs',
      'orcad-artifacts',
      'profiles'
    ])
    // A 1.7.x terminal daemon may run from this cache; the retention sweep retires it.
    expect(read(join(root, LEGACY_ARTIFACT_CACHE_DIR, 'linux-x64', 'slot-1', 'loftd.js'))).toBe(
      'slot'
    )
    expect(read(join(root, 'loftd-migration-blobs', '.loftd-migration-staging', 'm1', 'b'))).toBe(
      'blob'
    )
    expect(read(join(root, 'agent-loft-muse-usage.json'))).toBe('{"muse":1}')
    expect(readdirSync(join(root, 'profiles', 'work')).sort()).toEqual([
      'agent-loft-stats.json',
      'loftd-held-fence-tokens.json'
    ])
  })

  it('drops a 1.7.1 copy only when the new copy parses; never drops a differing old file', () => {
    const root = tempRoot()
    const work = join(root, 'profiles', 'work')
    // A 1.7.1 copy beside a valid new file: the old copy goes.
    write(join(root, LEGACY_STATS_FILE), '{"old":1}')
    write(join(root, 'agent-loft-stats.json'), '{"new":1}')
    // A 1.7.1 copy beside a torn new file: both stay.
    write(join(work, LEGACY_STATS_FILE), '{"old":2}')
    write(join(work, 'agent-loft-stats.json'), '{"torn"')
    // A file 1.7.1 never copied, under both names with different contents: both stay.
    write(join(root, LEGACY_MUSE_USAGE_FILE), '{"old":3}')
    write(join(root, 'agent-loft-muse-usage.json'), '{"new":3}')
    // And with the same bytes: the old one goes.
    write(join(work, LEGACY_MUSE_USAGE_FILE), '{"same":4}')
    write(join(work, 'agent-loft-muse-usage.json'), '{"same":4}')
    write(join(root, '.agent-loft-1.7.1-names-copied'), '')

    const logs = runProfileSteps(root)

    expect(readdirSync(root).sort()).toEqual([
      'agent-loft-muse-usage.json',
      'agent-loft-stats.json',
      LEGACY_MUSE_USAGE_FILE,
      'profiles'
    ])
    expect(read(join(root, LEGACY_MUSE_USAGE_FILE))).toBe('{"old":3}')
    expect(readdirSync(work).sort()).toEqual([
      'agent-loft-muse-usage.json',
      'agent-loft-stats.json',
      LEGACY_STATS_FILE
    ])
    expect(read(join(work, LEGACY_STATS_FILE))).toBe('{"old":2}')
    expect(logs.filter((line) => line.includes('also exists'))).toHaveLength(2)
  })

  it('finishes a database move a crash cut short and leaves nothing behind', () => {
    const root = tempRoot()
    // The crash came after the journal moved and before the main file did.
    write(join(root, 'agent-loft-github-cache.db-wal'), 'wal')
    write(join(root, LEGACY_GITHUB_CACHE_DB_FILE), SQLITE)
    // 1.7.1 crashed while staging a copy.
    write(
      join(
        root,
        `agent-loft-stats.json.copying-41-${'0'.repeat(8)}-0000-4000-8000-${'0'.repeat(12)}`
      ),
      '{'
    )

    runProfileSteps(root)

    expect(readdirSync(root).sort()).toEqual([
      'agent-loft-github-cache.db',
      'agent-loft-github-cache.db-wal'
    ])
    expect(read(join(root, 'agent-loft-github-cache.db-wal'))).toBe('wal')
  })

  it('keeps an old database beside a new one, journals included', () => {
    const root = tempRoot()
    write(join(root, LEGACY_GITHUB_CACHE_DB_FILE), SQLITE)
    write(join(root, `${LEGACY_GITHUB_CACHE_DB_FILE}-wal`), 'old wal')
    write(join(root, 'agent-loft-github-cache.db'), Buffer.from('not a database'))

    expect(
      moveLegacyDatabase(
        join(root, LEGACY_GITHUB_CACHE_DB_FILE),
        join(root, 'agent-loft-github-cache.db'),
        { whenBothPresent: 'drop-old-if-new-valid' }
      )
    ).toBe('kept-both')
    expect(read(join(root, `${LEGACY_GITHUB_CACHE_DB_FILE}-wal`))).toBe('old wal')
  })
})

describe('home folder steps', () => {
  it('moves the desktop entries of ~/.orca, the skill folders and ~/.codex bookkeeping', () => {
    const homeDir = tempRoot()
    write(join(homeDir, LEGACY_DOT_DIR, 'host-settings', 'terminal.json'), '{"a":1}')
    write(join(homeDir, LEGACY_DOT_DIR, 'claude-theme-sync.json'), '{}')
    // A host server's data in ~/.orca is not the desktop's to move.
    write(join(homeDir, LEGACY_DOT_DIR, LEGACY_DATA_FILE), '{}')
    write(join(homeDir, '.agents', LEGACY_SKILL_DIGESTS_FOLDER, 'skill.json'), '{}')
    write(join(homeDir, '.codex', LEGACY_HISTORY_CLEANUP_STAMP_FILE), '{}')
    write(join(homeDir, '.codex', `memories${LEGACY_PROFILE_MERGE_SUFFIX}`, 'a.md'), 'a')

    runHomeSteps(homeDir)
    runHomeSteps(homeDir)

    expect(read(join(homeDir, '.agent-loft', 'host-settings', 'terminal.json'))).toBe('{"a":1}')
    expect(existsSync(join(homeDir, '.agent-loft', 'claude-theme-sync.json'))).toBe(true)
    expect(readdirSync(join(homeDir, LEGACY_DOT_DIR))).toEqual([LEGACY_DATA_FILE])
    expect(readdirSync(join(homeDir, '.agents'))).toEqual(['.agent-loft-skill-digests'])
    expect(readdirSync(join(homeDir, '.codex')).sort()).toEqual([
      '.agent-loft-history-cleanup-stamp.json',
      'memories.agent-loft-profile-merge'
    ])
  })

  it('merges a folder present under both names without overwriting a newer file', () => {
    const homeDir = tempRoot()
    write(join(homeDir, LEGACY_DOT_DIR, 'host-settings', 'old-only.json'), 'old')
    write(join(homeDir, LEGACY_DOT_DIR, 'host-settings', 'both.json'), 'old')
    write(join(homeDir, '.agent-loft', 'host-settings', 'both.json'), 'new')

    runHomeSteps(homeDir)

    expect(read(join(homeDir, '.agent-loft', 'host-settings', 'old-only.json'))).toBe('old')
    expect(read(join(homeDir, '.agent-loft', 'host-settings', 'both.json'))).toBe('new')
    expect(read(join(homeDir, LEGACY_DOT_DIR, 'host-settings', 'both.json'))).toBe('old')
  })
})

describe('workspace .orca entries', () => {
  it('moves only the named entry and adds the new folder to the ignore line Agent Loft wrote', () => {
    const folder = tempRoot()
    write(join(folder, LEGACY_DOT_DIR, 'bot-tools.json'), '{"tools":[]}')
    write(join(folder, LEGACY_DOT_DIR, 'issue-command'), 'run')
    write(join(folder, '.gitignore'), `node_modules\n${LEGACY_DOT_DIR}\n`)

    adoptWorkspaceEntry(folder, 'bot-tools.json')
    adoptWorkspaceEntry(folder, 'bot-tools.json')

    expect(read(join(folder, '.agent-loft', 'bot-tools.json'))).toBe('{"tools":[]}')
    expect(readdirSync(join(folder, LEGACY_DOT_DIR))).toEqual(['issue-command'])
    expect(read(join(folder, '.gitignore'))).toBe(`node_modules\n${LEGACY_DOT_DIR}\n.agent-loft\n`)
  })

  it('replaces the ignore line once the old folder is empty and leaves other ignore files alone', () => {
    const folder = tempRoot()
    write(join(folder, LEGACY_DOT_DIR, 'agent-files-ledger.json'), '{}')
    write(join(folder, '.gitignore'), `${LEGACY_DOT_DIR}/\ndist\n`)
    const untouched = tempRoot()
    write(join(untouched, LEGACY_DOT_DIR, 'bot-tools.json'), '{}')
    write(join(untouched, '.gitignore'), 'dist\n')

    adoptWorkspaceEntry(folder, 'agent-files-ledger.json')
    adoptWorkspaceEntry(untouched, 'bot-tools.json')

    expect(existsSync(join(folder, LEGACY_DOT_DIR))).toBe(false)
    expect(read(join(folder, '.gitignore'))).toBe('.agent-loft\ndist\n')
    expect(read(join(untouched, '.gitignore'))).toBe('dist\n')
  })

  it('never moves through a symlinked .orca folder', () => {
    const folder = tempRoot()
    const elsewhere = tempRoot()
    write(join(elsewhere, 'bot-tools.json'), '{}')
    symlinkSync(elsewhere, join(folder, LEGACY_DOT_DIR))

    adoptWorkspaceEntry(folder, 'bot-tools.json')

    expect(existsSync(join(elsewhere, 'bot-tools.json'))).toBe(true)
    expect(existsSync(join(folder, '.agent-loft'))).toBe(false)
  })
})
