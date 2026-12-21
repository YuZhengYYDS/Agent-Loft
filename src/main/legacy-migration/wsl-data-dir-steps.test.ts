import { spawn, spawnSync } from 'node:child_process'
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LEGACY_WSL_DATA_DIR } from '../../shared/legacy/orca-persisted-names'
import { LOFT_WSL_DATA_DIR } from '../../shared/loft-persisted-names'
import { movedWslDataDirPath } from './wsl-data-dir-names'
import { moveWslDataDirs, type RunGuestScript } from './wsl-data-dir-move'
import { parseWslDataDirMoveOutput, wslDataDirMoveScript } from './wsl-data-dir-steps'

const homes: string[] = []
const children: { kill(): void }[] = []
afterEach(() => {
  for (const child of children.splice(0)) {
    child.kill()
  }
  for (const home of homes.splice(0)) {
    rmSync(home, { recursive: true, force: true })
  }
})

function guestHome(): string {
  const home = mkdtempSync(join(tmpdir(), 'loft-wsl-data-dir-'))
  homes.push(home)
  return home
}

function write(path: string, content: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

const runIn =
  (home: string): RunGuestScript =>
  async (_distro, script) => {
    const result = spawnSync('bash', ['-c', script], {
      env: { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin' },
      encoding: 'utf8'
    })
    return { code: result.status, stdout: result.stdout }
  }

function store(accounts: { codex: object[]; claude: object[] }) {
  const state = { codexManagedAccounts: accounts.codex, claudeManagedAccounts: accounts.claude }
  return {
    state,
    getSettings: () => state as never,
    updateSettings: (patch: object) => void Object.assign(state, patch)
  }
}

describe('1.8.0/wsl-data-dir', () => {
  it('maps saved Linux and UNC paths by whole segments only', () => {
    expect(movedWslDataDirPath('/home/u/.local/share/orca/codex-accounts/a/home')).toBe(
      '/home/u/.local/share/agent-loft/codex-accounts/a/home'
    )
    expect(
      movedWslDataDirPath(
        '\\\\wsl.localhost\\Ubuntu\\home\\u\\.local\\share\\orca\\codex-accounts\\a\\home'
      )
    ).toBe('\\\\wsl.localhost\\Ubuntu\\home\\u\\.local\\share\\agent-loft\\codex-accounts\\a\\home')
    expect(movedWslDataDirPath('/home/u/.local/share/orca-other/x')).toBeNull()
    expect(movedWslDataDirPath('/home/u/.local/share/agent-loft/x')).toBeNull()
  })

  it('waits while a process uses the old folder, then moves it, merges, and rewrites saved paths', async () => {
    const home = guestHome()
    const old = join(home, LEGACY_WSL_DATA_DIR)
    const next = join(home, LOFT_WSL_DATA_DIR)
    const codexHome = join(old, 'codex-accounts', 'acct', 'home')
    write(join(codexHome, 'auth.json'), '{"a":1}')
    write(join(old, 'claude-profiles', 'cl', 'home', '.claude.json'), '{}')
    // 1.8.0 created a new account and the CLI bridge while the move waited.
    write(join(next, 'codex-accounts', 'fresh', 'home', 'auth.json'), '{"f":1}')
    write(join(next, 'bridge.ps1'), 'new')
    write(join(old, 'bridge.ps1'), 'old')
    const linux = (dir: string, id: string) => `/home/u/${dir}/codex-accounts/${id}/home`
    const accounts = store({
      codex: [
        { id: 'acct', wslDistro: 'Ubuntu', wslLinuxHomePath: linux(LEGACY_WSL_DATA_DIR, 'acct') },
        { id: 'host', wslDistro: null, managedHomePath: '/Users/u/.agent-loft/codex/home' }
      ],
      claude: [
        {
          id: 'cl',
          wslDistro: 'Ubuntu',
          wslLinuxAuthPath: `/home/u/${LEGACY_WSL_DATA_DIR}/claude-profiles/cl/home`
        }
      ]
    })
    const session = spawn('sleep', ['30'], {
      cwd: codexHome,
      env: { CODEX_HOME: codexHome, PATH: '/bin' }
    })
    children.push(session)
    await new Promise((resolve) => setTimeout(resolve, 200))

    const waiting = await moveWslDataDirs(accounts, runIn(home), () => {})
    expect(waiting.get('Ubuntu')).toEqual({ state: 'deferred', pids: [session.pid] })
    expect(lstatSync(old).isDirectory()).toBe(true)
    expect(accounts.state.codexManagedAccounts[0]).toMatchObject({
      wslLinuxHomePath: linux(LEGACY_WSL_DATA_DIR, 'acct')
    })

    session.kill()
    await new Promise((resolve) => session.once('exit', resolve))
    const moved = await moveWslDataDirs(accounts, runIn(home), () => {})
    expect(moved.get('Ubuntu')).toEqual({ state: 'moved' })
    expect(readFileSync(old, 'utf8')).toContain(`~/${LOFT_WSL_DATA_DIR}`)
    expect(readFileSync(join(next, 'codex-accounts', 'acct', 'home', 'auth.json'), 'utf8')).toBe(
      '{"a":1}'
    )
    expect(readdirSync(join(next, 'codex-accounts')).sort()).toEqual(['acct', 'fresh'])
    expect(readFileSync(join(next, 'bridge.ps1'), 'utf8')).toBe('new')
    const kept = readdirSync(join(next, 'moved-from-1.7'))
    expect(kept).toHaveLength(1)
    expect(readFileSync(join(next, 'moved-from-1.7', kept[0], 'orca', 'bridge.ps1'), 'utf8')).toBe(
      'old'
    )
    expect(accounts.state.codexManagedAccounts).toEqual([
      { id: 'acct', wslDistro: 'Ubuntu', wslLinuxHomePath: linux(LOFT_WSL_DATA_DIR, 'acct') },
      { id: 'host', wslDistro: null, managedHomePath: '/Users/u/.agent-loft/codex/home' }
    ])
    expect(accounts.state.claudeManagedAccounts[0]).toMatchObject({
      wslLinuxAuthPath: `/home/u/${LOFT_WSL_DATA_DIR}/claude-profiles/cl/home`
    })
    // Nothing left to move: no saved path is old, and the guest script reports moved again.
    expect((await moveWslDataDirs(accounts, runIn(home), () => {})).size).toBe(0)
    expect(
      parseWslDataDirMoveOutput((await runIn(home)('Ubuntu', wslDataDirMoveScript())).stdout)
    ).toEqual({ state: 'moved' })
  })

  it('finishes a move that crashed after the rename: the notice is written and paths follow', async () => {
    const home = guestHome()
    write(join(home, LOFT_WSL_DATA_DIR, 'codex-accounts', 'a', 'home', 'auth.json'), '{}')
    const accounts = store({
      codex: [
        {
          id: 'a',
          wslDistro: 'D',
          wslLinuxHomePath: `/h/${LEGACY_WSL_DATA_DIR}/codex-accounts/a/home`
        }
      ],
      claude: []
    })
    expect((await moveWslDataDirs(accounts, runIn(home), () => {})).get('D')).toEqual({
      state: 'moved'
    })
    expect(lstatSync(join(home, LEGACY_WSL_DATA_DIR)).isFile()).toBe(true)
    expect(accounts.state.codexManagedAccounts[0]).toMatchObject({
      wslLinuxHomePath: `/h/${LOFT_WSL_DATA_DIR}/codex-accounts/a/home`
    })
  })
})
