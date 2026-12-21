import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LEGACY_BARE_DISPATCHER_MARKER } from '../../shared/legacy/orca-persisted-names'
import { removeLegacyCommandLinks } from './cli-command-links-step'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function fixture() {
  const homeDir = mkdtempSync(join(tmpdir(), 'loft-links-'))
  dirs.push(homeDir)
  const bin = join(homeDir, '.local', 'bin')
  mkdirSync(bin, { recursive: true })
  const run = () =>
    removeLegacyCommandLinks({
      root: homeDir,
      homeDir,
      systemBinDir: join(homeDir, 'none'),
      log: () => {}
    })
  return { homeDir, bin, run }
}

describe('1.8.0/cli-command-links', () => {
  it('removes Agent Loft links under the old names and keeps every other entry', () => {
    const { homeDir, bin, run } = fixture()
    const other = join(homeDir, 'upstream', 'Orca.app', 'Contents', 'Resources', 'bin')
    mkdirSync(other, { recursive: true })
    writeFileSync(join(other, 'orca'), '')
    // Dangling on purpose: macOS 1.7.x removed the target but not a link made to it.
    symlinkSync('/Applications/Agent Loft.app/Contents/Resources/bin/orca', join(bin, 'orca'))
    symlinkSync(join(other, 'orca'), join(bin, 'orca-ide'))

    run()
    expect(readdirSync(bin)).toEqual(['orca-ide'])
    run()
    expect(readdirSync(bin)).toEqual(['orca-ide'])
  })

  it('leaves a regular file named orca alone', () => {
    const { bin, run } = fixture()
    writeFileSync(join(bin, 'orca'), '#!/bin/sh\n')
    run()
    expect(lstatSync(join(bin, 'orca')).isFile()).toBe(true)
  })

  it('follows a relative link target, and links agent-loft beside the launcher it pointed at', () => {
    const { homeDir, bin, run } = fixture()
    const appBin = join(homeDir, 'opt', 'Agent Loft', 'resources', 'bin')
    mkdirSync(appBin, { recursive: true })
    writeFileSync(join(appBin, 'agent-loft'), '')
    symlinkSync('../../opt/Agent Loft/resources/bin/orca-ide', join(bin, 'orca-ide'))

    run()
    expect(readdirSync(bin)).toEqual(['agent-loft'])
    expect(readlinkSync(join(bin, 'agent-loft'))).toBe(join(appBin, 'agent-loft'))
  })

  it('removes the marked bare dispatcher script and keeps an unmarked one', () => {
    const { bin, run } = fixture()
    writeFileSync(
      join(bin, 'orca'),
      `#!/usr/bin/env bash\n${LEGACY_BARE_DISPATCHER_MARKER}\nexec x\n`
    )
    writeFileSync(join(bin, 'orca-ide'), '#!/bin/sh\necho mine\n')
    run()
    expect(readdirSync(bin)).toEqual(['orca-ide'])
  })

  it('matches the AppImage launcher cache', () => {
    const { homeDir, bin, run } = fixture()
    symlinkSync(
      join(homeDir, '.cache', 'orca', 'appimage', 'abc', 'orca-ide'),
      join(bin, 'orca-ide')
    )
    run()
    expect(readdirSync(bin)).toEqual([])
  })
})
