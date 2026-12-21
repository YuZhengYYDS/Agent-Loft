import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  __resetWslFishHistoryAdoptions,
  adoptLegacyWslFishHistory,
  wslFishHistoryAdoptionScript
} from './wsl-fish-history-cleanup'

function runInGuest(home: string, xdg: string | undefined): void {
  execFileSync('sh', ['-c', wslFishHistoryAdoptionScript('abc123')], {
    env: {
      PATH: process.env.PATH ?? '',
      HOME: home,
      ...(xdg === undefined ? {} : { XDG_DATA_HOME: xdg })
    }
  })
}

describe('WSL fish history adoption', () => {
  it('moves a 1.7.x history file to the new name and only appends to an existing one', () => {
    const home = mkdtempSync(join(tmpdir(), 'loft-wsl-fish-'))
    const fishDir = join(home, '.local', 'share', 'fish')
    mkdirSync(fishDir, { recursive: true })
    writeFileSync(join(fishDir, 'orca_abc123_history'), '- cmd: ls\n')
    runInGuest(home, 'relative/dir')
    expect(readdirSync(fishDir)).toEqual(['loft_abc123_history'])
    expect(readFileSync(join(fishDir, 'loft_abc123_history'), 'utf8')).toBe('- cmd: ls\n')

    writeFileSync(join(fishDir, 'orca_abc123_history'), '- cmd: other\n')
    runInGuest(home, undefined)
    expect(readFileSync(join(fishDir, 'loft_abc123_history'), 'utf8')).toBe(
      '- cmd: ls\n- cmd: other\n'
    )
    expect(readdirSync(fishDir)).toEqual(['loft_abc123_history'])
  })

  it('puts a failed append back under the old name and later merges stranded .merging files', () => {
    const home = mkdtempSync(join(tmpdir(), 'loft-wsl-fish-'))
    const fishDir = join(home, '.local', 'share', 'fish')
    mkdirSync(join(fishDir, 'loft_abc123_history'), { recursive: true })
    writeFileSync(join(fishDir, 'orca_abc123_history'), '- cmd: ls\n')
    runInGuest(home, undefined)
    expect(readFileSync(join(fishDir, 'orca_abc123_history'), 'utf8')).toBe('- cmd: ls\n')

    rmSync(join(fishDir, 'loft_abc123_history'), { recursive: true })
    writeFileSync(join(fishDir, 'loft_abc123_history'), '- cmd: pwd\n')
    writeFileSync(join(fishDir, 'orca_abc123_history.merging-9'), '- cmd: stranded\n')
    runInGuest(home, undefined)
    expect(readFileSync(join(fishDir, 'loft_abc123_history'), 'utf8')).toBe(
      '- cmd: pwd\n- cmd: ls\n- cmd: stranded\n'
    )
    expect(readdirSync(fishDir)).toEqual(['loft_abc123_history'])
  })

  it('honours an absolute XDG_DATA_HOME', () => {
    const xdg = mkdtempSync(join(tmpdir(), 'loft-wsl-xdg-'))
    mkdirSync(join(xdg, 'fish'))
    writeFileSync(join(xdg, 'fish', 'orca_abc123_history'), 'x')
    runInGuest('/nonexistent', xdg)
    expect(readdirSync(join(xdg, 'fish'))).toEqual(['loft_abc123_history'])
  })

  it('starts wsl.exe once per distro and worktree', async () => {
    __resetWslFishHistoryAdoptions()
    let calls = 0
    const run = async (): Promise<never> => {
      calls += 1
      throw new Error('wsl unavailable')
    }
    await adoptLegacyWslFishHistory('Ubuntu', 'abc123', run as never)
    await adoptLegacyWslFishHistory('Ubuntu', 'abc123', run as never)
    await adoptLegacyWslFishHistory('Debian', 'abc123', run as never)
    expect(calls).toBe(2)
  })

  it('runs only for a valid hash and swallows launch failures', async () => {
    __resetWslFishHistoryAdoptions()
    const calls: string[] = []
    const failing = async (spec: { script?: string }): Promise<never> => {
      calls.push(spec.script ?? '')
      throw new Error('wsl unavailable')
    }
    await adoptLegacyWslFishHistory('Ubuntu', 'abc123', failing as never)
    await adoptLegacyWslFishHistory('Ubuntu', 'a; rm -rf ~', failing as never)
    expect(calls).toHaveLength(1)
  })
})
