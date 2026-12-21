import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  adoptLegacyFishHistoryFile,
  deleteFishHistoryFile,
  fishHistorySessionName,
  isSafeFishHistorySession,
  sweepOrphanedFishHistoryFiles
} from './fish-history-session'

const HASH = 'abc123'

describe('fish history sessions', () => {
  it('names new sessions loft_ and still accepts the 1.7.x orca_ name', () => {
    expect(fishHistorySessionName(HASH)).toBe('loft_abc123')
    expect(isSafeFishHistorySession('loft_abc123')).toBe(true)
    expect(isSafeFishHistorySession('orca_abc123')).toBe(true)
    expect(isSafeFishHistorySession('loft_relay_abc123')).toBe(true)
    expect(isSafeFishHistorySession('other_abc123')).toBe(false)
  })

  it('moves a 1.7.x history file under the new name, and appends later entries of a surviving 1.7.x pane', () => {
    const dir = mkdtempSync(join(tmpdir(), 'loft-fish-'))
    writeFileSync(join(dir, 'orca_abc123_history'), '- cmd: ls\n')
    adoptLegacyFishHistoryFile(HASH, dir)
    expect(readdirSync(dir)).toEqual(['loft_abc123_history'])
    expect(readFileSync(join(dir, 'loft_abc123_history'), 'utf8')).toBe('- cmd: ls\n')
    writeFileSync(join(dir, 'orca_abc123_history'), '- cmd: other\n')
    adoptLegacyFishHistoryFile(HASH, dir)
    expect(readFileSync(join(dir, 'loft_abc123_history'), 'utf8')).toBe('- cmd: ls\n- cmd: other\n')
    expect(readdirSync(dir)).toEqual(['loft_abc123_history'])
  })

  it('puts a failed merge back under the old name, then merges and removes stranded .merging files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'loft-fish-'))
    mkdirSync(join(dir, 'loft_abc123_history'))
    writeFileSync(join(dir, 'orca_abc123_history'), '- cmd: ls\n')
    adoptLegacyFishHistoryFile(HASH, dir)
    expect(readFileSync(join(dir, 'orca_abc123_history'), 'utf8')).toBe('- cmd: ls\n')
    expect(readdirSync(dir).sort()).toEqual(['loft_abc123_history', 'orca_abc123_history'])

    rmSync(join(dir, 'loft_abc123_history'), { recursive: true })
    writeFileSync(join(dir, 'loft_abc123_history'), '- cmd: pwd\n')
    writeFileSync(join(dir, 'orca_abc123_history.merging-42'), '- cmd: stranded\n')
    adoptLegacyFishHistoryFile(HASH, dir)
    expect(readFileSync(join(dir, 'loft_abc123_history'), 'utf8')).toBe(
      '- cmd: pwd\n- cmd: ls\n- cmd: stranded\n'
    )
    expect(readdirSync(dir)).toEqual(['loft_abc123_history'])
  })

  it('deletes stranded .merging files with the history and in the sweep', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'loft-fish-'))
    for (const name of ['orca_abc123_history.merging-7', 'loft_abc123_history']) {
      writeFileSync(join(dir, name), '')
    }
    expect(deleteFishHistoryFile('loft_abc123', [dir])).toBe(true)
    expect(readdirSync(dir)).toEqual([])
    writeFileSync(join(dir, 'orca_dd_history.merging-7'), '')
    writeFileSync(join(dir, 'loft_ee_history'), '')
    expect(await sweepOrphanedFishHistoryFiles(new Set(['ee']), [dir])).toBe(1)
    expect(readdirSync(dir)).toEqual(['loft_ee_history'])
  })

  it('deletes the history under both names', () => {
    const dir = mkdtempSync(join(tmpdir(), 'loft-fish-'))
    for (const name of ['orca_abc123_history', 'loft_abc123_history', 'loft_other_history']) {
      writeFileSync(join(dir, name), '')
    }
    expect(deleteFishHistoryFile('loft_abc123', [dir])).toBe(true)
    expect(readdirSync(dir)).toEqual(['loft_other_history'])
  })

  it('sweeps orphaned history of either name and keeps live ones', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'loft-fish-'))
    mkdirSync(dir, { recursive: true })
    for (const name of ['orca_aa_history', 'loft_bb_history', 'loft_cc_history', 'unrelated']) {
      writeFileSync(join(dir, name), '')
    }
    const removed = await sweepOrphanedFishHistoryFiles(new Set(['cc']), [dir])
    expect(removed).toBe(2)
    expect(readdirSync(dir).sort()).toEqual(['loft_cc_history', 'unrelated'])
  })
})
