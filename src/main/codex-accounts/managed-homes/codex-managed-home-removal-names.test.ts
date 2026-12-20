import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_CODEX_COPIES_TRASH_DIR,
  LEGACY_HISTORY_CLEANUP_FILE,
  LEGACY_PROFILE_MERGE_SUFFIX
} from '../../../shared/legacy/orca-persisted-names'
import {
  KEEP_ON_REMOVAL_SCRIPT,
  removeManagedHomeKeepingSharedHistory
} from './codex-managed-home-lifecycle'

const NEW_MANIFEST = '.agent-loft-history-cleanup.json'
const NEW_MERGE_SUFFIX = '.agent-loft-profile-merge'
const NEW_TRASH = '.agent-loft-copies-trash.agent-loft-profile-merge'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

type Names = 'old' | 'new' | 'both' | 'none'

function pick(names: Names, legacy: string, current: string): string[] {
  return { old: [legacy], new: [current], both: [legacy, current], none: [] }[names]
}

function seedHome(names: Names): { home: string; kept: string[] } {
  const root = mkdtempSync(join(tmpdir(), 'codex-home-removal-'))
  roots.push(root)
  const home = join(root, 'home')
  mkdirSync(join(home, 'sessions'), { recursive: true })
  for (const file of [
    'auth.json',
    'config.toml',
    'history.jsonl',
    'state_5.sqlite',
    'state_5.sqlite-wal'
  ]) {
    writeFileSync(join(home, file), 'x')
  }
  const manifests = pick(names, LEGACY_HISTORY_CLEANUP_FILE, NEW_MANIFEST)
  const merges = pick(
    names,
    `memories${LEGACY_PROFILE_MERGE_SUFFIX}`,
    `memories${NEW_MERGE_SUFFIX}`
  )
  const trash = pick(names, LEGACY_CODEX_COPIES_TRASH_DIR, NEW_TRASH)
  for (const file of manifests) {
    writeFileSync(join(home, file), '{}')
  }
  for (const folder of [...merges, ...trash]) {
    mkdirSync(join(home, folder))
    writeFileSync(join(home, folder, 'rollout.jsonl'), 'x')
  }
  const databases = manifests.length > 0 ? ['state_5.sqlite', 'state_5.sqlite-wal'] : []
  const kept = ['history.jsonl', 'sessions', ...manifests, ...merges, ...trash, ...databases]
  return { home, kept: kept.sort() }
}

const CASES: Names[] = ['old', 'new', 'both', 'none']

describe('removing a managed Codex home under either bookkeeping name', () => {
  it.each(CASES)('keeps the same history with %s names (in-process removal)', async (names) => {
    const { home, kept } = seedHome(names)
    await expect(removeManagedHomeKeepingSharedHistory(home)).resolves.toBe(true)
    expect(readdirSync(home).sort()).toEqual(kept)
  })

  it.skipIf(process.platform === 'win32')(
    'keeps the same history with each name set (guest shell script)',
    () => {
      for (const names of CASES) {
        const { home, kept } = seedHome(names)
        execFileSync('bash', ['-c', KEEP_ON_REMOVAL_SCRIPT, 'bash', home])
        expect(readdirSync(home).sort(), names).toEqual(kept)
      }
    }
  )
})
