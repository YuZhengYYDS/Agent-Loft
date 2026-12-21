import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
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
import {
  profileStateAccessPaths,
  publishAccessOwner
} from '../../persistence/profile-state/access/profile-state-access-owner'
import { liveProfileStateParticipant } from '../../legacy-migration/legacy-profile-state-participant'

const homes: string[] = []

afterEach(() => {
  for (const dir of homes.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

// A host with only what the check needs on PATH: no `hostname`, as on minimal images.
function minimalPath(h: string): string {
  const bin = join(h, 'bin')
  mkdirSync(bin)
  for (const tool of ['cat', 'dirname', 'grep', 'ps', 'readlink', 'sed', 'stat', 'tr', 'uname']) {
    const found = ['/bin', '/usr/bin'].map((dir) => join(dir, tool)).find(existsSync)
    if (found) {
      symlinkSync(found, join(bin, tool))
    }
  }
  return bin
}

function check(pairs: [string, string][], incumbentDir: string | null = null, path?: string) {
  return execFileSync('/bin/sh', ['-c', crossingMoveCheckCommand(pairs, incumbentDir)], {
    encoding: 'utf8',
    env: { ...process.env, ...(path ? { PATH: path } : {}) }
  }).trim()
}

describe.skipIf(process.platform === 'win32')('the check before a move off 1.7.x', () => {
  it('refuses before anything stops whatever the startup step would refuse, and nothing more', () => {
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
    const shared = join(h, LEGACY_DOT_DIR)
    const path = minimalPath(h)
    expect(check(pairs, null, path)).toBe('LOFT_MOVE_OK')

    // This process stands for the 1.7.x server: live, on this computer, registered as 1.7.x does.
    const live = publishAccessOwner(profileStateAccessPaths(shared), false)
    const entry = join(shared, '.profile-state-access', 'participants', live.token)
    const ownerFile = join(entry, `${live.token}.owner`)
    const record: Record<string, unknown> = JSON.parse(readFileSync(ownerFile, 'utf8'))
    const slot = join(h, LEGACY_REMOTE_DIR, 'slot')
    mkdirSync(slot)
    const judged = (incumbentPid: number | null) => {
      writeFileSync(join(slot, '.orcad-pid'), incumbentPid === null ? '' : String(incumbentPid))
      const verdict = check(pairs, slot, path)
      const startup = liveProfileStateParticipant(shared)
      return { verdict, startupRefuses: startup !== null }
    }

    // A live owner the move does not stop: the startup step would refuse it.
    expect(judged(null)).toEqual({
      verdict: `LOFT_MOVE_REFUSED a process (pid ${process.pid}) on this computer still uses ${shared}`,
      startupRefuses: true
    })
    // The server the move stops is let through.
    expect(judged(process.pid).verdict).toBe('LOFT_MOVE_OK')

    const rewrite = (fields: Record<string, unknown> | string) =>
      writeFileSync(ownerFile, typeof fields === 'string' ? fields : JSON.stringify(fields))
    const exited = spawnSync(process.execPath, ['-e', '0']).pid
    rewrite({ ...record, host: 'machine-b' })
    expect(judged(process.pid)).toEqual({
      verdict: `LOFT_MOVE_REFUSED a server on machine-b still uses ${shared}`,
      startupRefuses: true
    })
    rewrite('{"token":')
    expect(judged(process.pid)).toEqual({
      verdict: `LOFT_MOVE_REFUSED ${ownerFile} is malformed, so whether its server still runs cannot be told`,
      startupRefuses: true
    })
    // An owner proven gone is no obstacle to either; the startup step clears it.
    rewrite({ ...record, pid: exited })
    expect(judged(null)).toEqual({ verdict: 'LOFT_MOVE_OK', startupRefuses: false })
    rmSync(shared, { recursive: true })

    mkdirSync(join(h, 'elsewhere'))
    symlinkSync(join(h, 'elsewhere'), shared)
    expect(check(pairs)).toBe(`LOFT_MOVE_REFUSED ${shared} is a symbolic link`)
  })
})
