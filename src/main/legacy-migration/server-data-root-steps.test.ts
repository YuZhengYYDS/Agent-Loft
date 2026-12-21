import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_ACTIVATION_TRANSACTION_DIR,
  LEGACY_DAEMON_ACTIVE_FILE,
  LEGACY_DAEMON_LOCK_FILE,
  LEGACY_DOT_DIR,
  LEGACY_MACHINE_DIR_PREFIX,
  LEGACY_REMOTE_DIR,
  LEGACY_WSL_DOT_DIR
} from '../../shared/legacy/orca-persisted-names'
import {
  LOFT_DOT_DIR,
  LOFT_HOST_INSTALL_NAMES,
  LOFT_MACHINE_DIR_PREFIX,
  LOFT_MOVED_FROM_LEGACY_DIR,
  LOFT_RETIRED_LEGACY_RECORD_MARK,
  LOFT_WSL_DOT_DIR
} from '../../shared/loft-persisted-names'
import { MIGRATION_RECORD_FILE } from './migration-runner'
import { moveLegacyServerDataRoot, settleLegacyHostFolders } from './server-data-root-steps'
import { profileStateRoot } from '../bots/profile-state-root'
import { legacyLoftdSecretStateFileName } from '../loftd/credentials/loftd-secret-key-record'
import { legacyInstallRootFor, retireLegacyInstallRoot } from './server-install-root-retire'

const homes: string[] = []
const KEY = 'abcdef12'
const notLive = { processIsAlive: () => false }
// The key record a 1.7.x server on a shared home wrote; 1.8.0 adopts it from the profile state root.
const KEY_RECORD = legacyLoftdSecretStateFileName('machine-a')

function home(): string {
  const dir = mkdtempSync(join(tmpdir(), 'loft-host-root-'))
  homes.push(dir)
  return dir
}

function write(path: string, text: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, text)
}

function installRoot(h: string): { slotDir: string; legacy: string } {
  const slotDir = join(
    h,
    LOFT_HOST_INSTALL_NAMES.remoteDir,
    `${LOFT_HOST_INSTALL_NAMES.slotPrefix}1.8.0`
  )
  mkdirSync(slotDir, { recursive: true })
  return { slotDir, legacy: join(h, LEGACY_REMOTE_DIR) }
}

function legacyRecord(legacy: string, retired: boolean): void {
  write(
    join(legacy, LEGACY_DAEMON_ACTIVE_FILE),
    JSON.stringify(
      retired
        ? { schemaVersion: LOFT_RETIRED_LEGACY_RECORD_MARK }
        : { schemaVersion: 1, active: '1.7.1' }
    )
  )
}

afterEach(() => {
  for (const dir of homes.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('moveLegacyServerDataRoot', () => {
  it('moves a login home dot folder once, carrying its migration record, and leaves a notice file', () => {
    const h = home()
    const { slotDir, legacy } = installRoot(h)
    legacyRecord(legacy, true)
    const old = join(h, LEGACY_DOT_DIR)
    write(join(old, 'state.json'), 'state')
    write(join(old, 'repos', 'a', 'notes.md'), 'notes')
    write(join(old, 'agent-hooks', 'hook.sh'), 'hook')
    write(join(old, LEGACY_DAEMON_LOCK_FILE), JSON.stringify({ pid: 999_999 }))
    write(join(old, MIGRATION_RECORD_FILE), JSON.stringify({ version: 1, steps: { earlier: {} } }))

    const root = join(h, LOFT_DOT_DIR)
    moveLegacyServerDataRoot(root, slotDir, notLive)

    expect(readFileSync(join(root, 'state.json'), 'utf8')).toBe('state')
    expect(readFileSync(join(root, 'repos', 'a', 'notes.md'), 'utf8')).toBe('notes')
    expect(readFileSync(join(root, 'agent-hooks', 'hook.sh'), 'utf8')).toBe('hook')
    expect(existsSync(join(root, LEGACY_DAEMON_LOCK_FILE))).toBe(false)
    expect(lstatSync(old).isFile()).toBe(true)
    expect(readFileSync(old, 'utf8')).toContain(root)
    const steps = Object.keys(
      (JSON.parse(readFileSync(join(root, MIGRATION_RECORD_FILE), 'utf8')) as { steps: object })
        .steps
    )
    expect(steps.sort()).toEqual(['1.8.0/server-data-root', 'earlier'])
    // A rerun finds nothing left to move and changes nothing.
    writeFileSync(join(root, 'state.json'), 'newer')
    moveLegacyServerDataRoot(root, slotDir, notLive)
    expect(readFileSync(join(root, 'state.json'), 'utf8')).toBe('newer')
  })

  it('moves a WSL guest relay folder aside behind a notice file', () => {
    const h = home()
    write(join(h, LEGACY_WSL_DOT_DIR, 'hook-relay', 'relay.js'), 'js')

    moveLegacyServerDataRoot(join(h, LOFT_DOT_DIR), null, notLive)

    expect(lstatSync(join(h, LEGACY_WSL_DOT_DIR)).isFile()).toBe(true)
    const archive = join(h, LOFT_WSL_DOT_DIR, LOFT_MOVED_FROM_LEGACY_DIR)
    const [moved] = readdirSync(archive)
    expect(readFileSync(join(archive, moved!, 'hook-relay', 'relay.js'), 'utf8')).toBe('js')
  })

  it('moves a machine data root and the shared profile state its sealing key lives in', () => {
    const h = home()
    const old = join(h, `${LEGACY_MACHINE_DIR_PREFIX}${KEY}`)
    write(join(old, 'state.json'), 'state')
    write(join(h, LEGACY_DOT_DIR, KEY_RECORD), 'key')
    const root = join(h, `${LOFT_MACHINE_DIR_PREFIX}${KEY}`)
    const machineHome = join(h, LOFT_HOST_INSTALL_NAMES.remoteDir, 'hosts', KEY)
    const slot = join(machineHome, LOFT_HOST_INSTALL_NAMES.remoteDir, 'slot')

    settleLegacyHostFolders(root, () => slot)

    expect(readFileSync(join(root, 'state.json'), 'utf8')).toBe('state')
    expect(readFileSync(old, 'utf8')).toContain(root)
    expect(lstatSync(join(h, LEGACY_DOT_DIR)).isFile()).toBe(true)
    const stateRoot = profileStateRoot({ userData: root, appData: join(h, 'app'), home: h })
    expect(readFileSync(join(stateRoot, KEY_RECORD), 'utf8')).toBe('key')
  })

  it('leaves the shared profile state while this machine still runs a 1.7.x install', () => {
    const h = home()
    write(join(h, `${LEGACY_MACHINE_DIR_PREFIX}${KEY}`, 'state.json'), 'state')
    write(join(h, LEGACY_DOT_DIR, KEY_RECORD), 'key')
    const slot = join(
      h,
      LOFT_HOST_INSTALL_NAMES.remoteDir,
      'hosts',
      KEY,
      LOFT_HOST_INSTALL_NAMES.remoteDir,
      'slot'
    )
    legacyRecord(legacyInstallRootFor(slot)!, false)

    expect(() =>
      settleLegacyHostFolders(join(h, `${LOFT_MACHINE_DIR_PREFIX}${KEY}`), () => slot)
    ).toThrow(/still active/)
    expect(readFileSync(join(h, LEGACY_DOT_DIR, KEY_RECORD), 'utf8')).toBe('key')
  })

  it('refuses while a server still holds the old root, and moves nothing', () => {
    const h = home()
    const old = join(h, LEGACY_DOT_DIR)
    write(join(old, 'state.json'), 'state')
    write(join(old, LEGACY_DAEMON_LOCK_FILE), JSON.stringify({ pid: 4242 }))
    const root = join(h, LOFT_DOT_DIR)

    expect(() =>
      moveLegacyServerDataRoot(root, null, {
        processIsAlive: (pid) => pid === 4242,
        identity: () => 'matches'
      })
    ).toThrow(/still uses/u)
    expect(readFileSync(join(old, 'state.json'), 'utf8')).toBe('state')
    expect(existsSync(join(root, 'state.json'))).toBe(false)
  })

  it('refuses while a live terminal daemon is recorded in the old root', () => {
    const h = home()
    const old = join(h, LEGACY_DOT_DIR)
    write(join(old, 'daemon', 'daemon-v7.pid'), JSON.stringify({ pid: 5151 }))
    const root = join(h, LOFT_DOT_DIR)

    expect(() =>
      moveLegacyServerDataRoot(root, null, {
        processIsAlive: (pid) => pid === 5151,
        identity: () => 'unproven'
      })
    ).toThrow(/terminal daemon/u)
    expect(existsSync(join(old, 'daemon', 'daemon-v7.pid'))).toBe(true)
  })

  it('refuses before the 1.8.0 commit: a live 1.7.x record beside this slot', () => {
    const h = home()
    const { slotDir, legacy } = installRoot(h)
    legacyRecord(legacy, false)
    const old = join(h, LEGACY_DOT_DIR)
    write(join(old, 'state.json'), 'state')

    expect(() => moveLegacyServerDataRoot(join(h, LOFT_DOT_DIR), slotDir, notLive)).toThrow(
      /still active/u
    )
    expect(readFileSync(join(old, 'state.json'), 'utf8')).toBe('state')
  })

  it('finishes a move that stopped part way, keeping both copies of a name that exists twice', () => {
    const h = home()
    const old = join(h, `${LEGACY_MACHINE_DIR_PREFIX}${KEY}`)
    const root = join(h, `${LOFT_MACHINE_DIR_PREFIX}${KEY}`)
    // The crash left one entry moved and one written by both builds.
    write(join(root, 'moved.json'), 'moved')
    write(join(root, 'both.json'), 'new')
    write(join(old, 'both.json'), 'old')
    write(join(old, 'left.json'), 'left')

    moveLegacyServerDataRoot(root, null, notLive)

    expect(readFileSync(join(root, 'moved.json'), 'utf8')).toBe('moved')
    expect(readFileSync(join(root, 'left.json'), 'utf8')).toBe('left')
    expect(readFileSync(join(root, 'both.json'), 'utf8')).toBe('new')
    const [archived] = readdirSync(join(root, LOFT_MOVED_FROM_LEGACY_DIR))
    expect(
      readFileSync(join(root, LOFT_MOVED_FROM_LEGACY_DIR, archived!, 'both.json'), 'utf8')
    ).toBe('old')
    expect(lstatSync(old).isFile()).toBe(true)
  })

  it('keeps a 1.7.x database and its journal together when both builds wrote one', () => {
    const h = home()
    const old = join(h, LEGACY_DOT_DIR)
    const root = join(h, LOFT_DOT_DIR)
    write(join(old, 'orchestration.db'), 'old db')
    write(join(old, 'orchestration.db-wal'), 'old wal')
    write(join(root, 'orchestration.db'), 'new db')

    moveLegacyServerDataRoot(root, null, notLive)

    expect(readFileSync(join(root, 'orchestration.db'), 'utf8')).toBe('new db')
    // An old journal beside the new database would be replayed into it.
    expect(existsSync(join(root, 'orchestration.db-wal'))).toBe(false)
    const archive = join(root, LOFT_MOVED_FROM_LEGACY_DIR)
    const [moved] = readdirSync(archive)
    expect(readFileSync(join(archive, moved!, 'orchestration.db'), 'utf8')).toBe('old db')
    expect(readFileSync(join(archive, moved!, 'orchestration.db-wal'), 'utf8')).toBe('old wal')
  })

  it('refuses while a server on another computer takes part in the old root', () => {
    const h = home()
    const old = join(h, LEGACY_DOT_DIR)
    write(join(old, 'state.json'), 'state')
    const token = '33333333-3333-4333-8333-333333333333'
    write(
      join(old, '.profile-state-access', 'participants', token, `${token}.owner`),
      JSON.stringify({
        token,
        pid: 4242,
        host: `not-${hostname()}`,
        platform: process.platform,
        pidNamespace: null
      })
    )
    const root = join(h, LOFT_DOT_DIR)

    expect(() => moveLegacyServerDataRoot(root, null, notLive)).toThrow(/another computer/u)
    expect(readFileSync(join(old, 'state.json'), 'utf8')).toBe('state')
  })

  it('refuses an old root that is a symbolic link, and leaves the link', () => {
    const h = home()
    const target = join(h, 'elsewhere')
    write(join(target, 'state.json'), 'state')
    symlinkSync(target, join(h, LEGACY_DOT_DIR))
    const root = join(h, LOFT_DOT_DIR)

    expect(() => moveLegacyServerDataRoot(root, null, notLive)).toThrow(/symbolic link/u)
    expect(lstatSync(join(h, LEGACY_DOT_DIR)).isSymbolicLink()).toBe(true)
    expect(existsSync(join(root, 'state.json'))).toBe(false)
  })

  it('finishes a notice that was staged but not yet in place', () => {
    const h = home()
    const old = join(h, `${LEGACY_MACHINE_DIR_PREFIX}${KEY}`)
    const root = join(h, `${LOFT_MACHINE_DIR_PREFIX}${KEY}`)
    write(join(root, 'state.json'), 'state')
    write(`${old}.moved-notice`, 'notice')

    moveLegacyServerDataRoot(root, null, notLive)

    expect(readFileSync(old, 'utf8')).toBe('notice')
    expect(existsSync(`${old}.moved-notice`)).toBe(false)
  })
})

describe('retireLegacyInstallRoot', () => {
  it('replaces a retired login-home install root with a notice file and keeps its contents', () => {
    const h = home()
    const { slotDir, legacy } = installRoot(h)
    legacyRecord(legacy, true)
    write(join(legacy, 'old-slot', 'server.js'), 'js')

    expect(retireLegacyInstallRoot(slotDir, 7)).toBe('retired')

    expect(lstatSync(legacy).isFile()).toBe(true)
    const archive = join(
      h,
      LOFT_HOST_INSTALL_NAMES.remoteDir,
      LOFT_MOVED_FROM_LEGACY_DIR,
      'install-root-7'
    )
    expect(readFileSync(join(archive, 'old-slot', 'server.js'), 'utf8')).toBe('js')
  })

  it('keeps an install root that 1.7.x may still use', () => {
    for (const setUp of [
      (legacy: string) => legacyRecord(legacy, false),
      (legacy: string) => {
        legacyRecord(legacy, true)
        mkdirSync(join(legacy, LEGACY_ACTIVATION_TRANSACTION_DIR))
      },
      (legacy: string) => {
        legacyRecord(legacy, true)
        mkdirSync(join(legacy, 'hosts', 'other'), { recursive: true })
      }
    ]) {
      const h = home()
      const { slotDir, legacy } = installRoot(h)
      setUp(legacy)
      expect(retireLegacyInstallRoot(slotDir)).toBe('kept')
      expect(lstatSync(legacy).isDirectory()).toBe(true)
    }
  })

  it('maps a machine home slot to the 1.7.x machine home install root', () => {
    const loftHome = join('/home/u', LOFT_HOST_INSTALL_NAMES.remoteDir, 'hosts', KEY)
    const slot = join(loftHome, LOFT_HOST_INSTALL_NAMES.remoteDir, 'slot')
    expect(legacyInstallRootFor(slot)).toBe(
      join('/home/u', LEGACY_REMOTE_DIR, 'hosts', KEY, LEGACY_REMOTE_DIR)
    )
    expect(legacyInstallRootFor(join('/home/u', 'elsewhere', 'slot'))).toBeNull()
  })
})
