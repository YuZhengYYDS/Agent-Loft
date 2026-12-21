import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_DOT_DIR,
  LEGACY_MACHINE_DIR_PREFIX,
  LEGACY_REMOTE_DIR
} from '../../../shared/legacy/orca-persisted-names'
import {
  LOFT_DOT_DIR,
  LOFT_HOST_INSTALL_NAMES,
  LOFT_MACHINE_DIR_PREFIX
} from '../../../shared/loft-persisted-names'
import { crossingMoveCheckCommand, crossingMovePairs } from './loftd-crossing-move-check'

const homes: string[] = []

afterEach(() => {
  for (const dir of homes.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function check(pairs: [string, string][]): string {
  return execFileSync('/bin/sh', ['-c', crossingMoveCheckCommand(pairs)], {
    encoding: 'utf8'
  }).trim()
}

describe.skipIf(process.platform === 'win32')('the check before a move off 1.7.x', () => {
  it("passes plain folders and refuses a symbolic link or another computer's server before anything stops", () => {
    const h = mkdtempSync(join(tmpdir(), 'loft-move-check-'))
    homes.push(h)
    const pairs = crossingMovePairs({
      legacyUserDataDir: join(h, `${LEGACY_MACHINE_DIR_PREFIX}abcdef12`),
      loftUserDataDir: join(h, `${LOFT_MACHINE_DIR_PREFIX}abcdef12`),
      legacyRemoteHome: h,
      loftRemoteHome: h
    })
    // A machine root also moves the login home's shared profile state.
    expect(pairs).toEqual([
      [
        join(h, `${LEGACY_MACHINE_DIR_PREFIX}abcdef12`),
        join(h, `${LOFT_MACHINE_DIR_PREFIX}abcdef12`)
      ],
      [join(h, LEGACY_DOT_DIR), join(h, LOFT_DOT_DIR)],
      [join(h, LEGACY_REMOTE_DIR), join(h, LOFT_HOST_INSTALL_NAMES.remoteDir)]
    ])
    mkdirSync(join(h, `${LEGACY_MACHINE_DIR_PREFIX}abcdef12`, 'profiles'), { recursive: true })
    mkdirSync(join(h, LEGACY_REMOTE_DIR))
    expect(check(pairs)).toBe('LOFT_MOVE_OK')

    // Another computer's machine-key 1.7.x server registers in the shared home's profile state.
    const token = '33333333-3333-4333-8333-333333333333'
    const owner = join(h, LEGACY_DOT_DIR, '.profile-state-access', 'participants', token)
    mkdirSync(owner, { recursive: true })
    writeFileSync(
      join(owner, `${token}.owner`),
      JSON.stringify({ token, pid: 7, host: 'machine-b' })
    )
    expect(check(pairs)).toBe(
      `LOFT_MOVE_REFUSED a server on machine-b still uses ${join(h, LEGACY_DOT_DIR)}`
    )
    writeFileSync(
      join(owner, `${token}.owner`),
      JSON.stringify({ token, pid: 7, host: hostname() })
    )
    expect(check(pairs)).toBe('LOFT_MOVE_OK')
    rmSync(join(h, LEGACY_DOT_DIR), { recursive: true })

    mkdirSync(join(h, 'elsewhere'))
    symlinkSync(join(h, 'elsewhere'), join(h, LEGACY_DOT_DIR))
    expect(check(pairs)).toBe(`LOFT_MOVE_REFUSED ${join(h, LEGACY_DOT_DIR)} is a symbolic link`)
  })
})
