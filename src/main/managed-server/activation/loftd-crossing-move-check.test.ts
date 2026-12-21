import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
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
  it('passes plain folders and refuses a symbolic link before anything stops', () => {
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

    mkdirSync(join(h, 'elsewhere'))
    symlinkSync(join(h, 'elsewhere'), join(h, LEGACY_DOT_DIR))
    expect(check(pairs)).toBe(`LOFT_MOVE_REFUSED ${join(h, LEGACY_DOT_DIR)} is a symbolic link`)
  })
})
