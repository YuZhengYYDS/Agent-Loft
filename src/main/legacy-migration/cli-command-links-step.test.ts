import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { removeLegacyCommandLinks } from './cli-command-links-step'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('1.8.0/cli-command-links', () => {
  it('removes Agent Loft links under the old names and keeps every other link', () => {
    const homeDir = mkdtempSync(join(tmpdir(), 'loft-links-'))
    dirs.push(homeDir)
    const bin = join(homeDir, '.local', 'bin')
    mkdirSync(bin, { recursive: true })
    const other = join(homeDir, 'upstream', 'Orca.app', 'Contents', 'Resources', 'bin')
    mkdirSync(other, { recursive: true })
    writeFileSync(join(other, 'orca'), '')
    // Dangling on purpose: macOS 1.7.x removed the target but not a link made to it.
    symlinkSync('/Applications/Agent Loft.app/Contents/Resources/bin/orca', join(bin, 'orca'))
    symlinkSync(join(other, 'orca'), join(bin, 'orca-ide'))
    const run = () =>
      removeLegacyCommandLinks({
        root: homeDir,
        homeDir,
        systemBinDir: join(homeDir, 'none'),
        log: () => {}
      })

    run()
    expect(readdirSync(bin)).toEqual(['orca-ide'])
    run()
    expect(readdirSync(bin)).toEqual(['orca-ide'])
  })
})
