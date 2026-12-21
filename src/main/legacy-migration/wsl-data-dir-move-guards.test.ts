// The real guest script on a temp home; PATH shims stand in for a guest's tools and for a process
// that starts using the folder between the check and the move.
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LEGACY_WSL_DATA_DIR } from '../../shared/legacy/orca-persisted-names'
import { LOFT_WSL_DATA_DIR } from '../../shared/loft-persisted-names'
import { moveWslDataDirs, type RunGuestScript } from './wsl-data-dir-move'

const homes: string[] = []
afterEach(() => {
  for (const home of homes.splice(0)) {
    rmSync(home, { recursive: true, force: true })
  }
})

const real = (tool: string): string =>
  spawnSync('sh', ['-c', `command -v ${tool}`], {
    env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin' },
    encoding: 'utf8'
  }).stdout.trim()

/** A guest home with the old folder and one saved Codex path into it. */
function guest(options: { newExists: boolean }) {
  const home = mkdtempSync(join(tmpdir(), 'loft-wsl-guard-'))
  homes.push(home)
  const old = join(home, LEGACY_WSL_DATA_DIR)
  const next = join(home, LOFT_WSL_DATA_DIR)
  mkdirSync(join(old, 'codex-accounts', 'a', 'home'), { recursive: true })
  writeFileSync(join(old, 'codex-accounts', 'a', 'home', 'auth.json'), '{}')
  if (options.newExists) {
    mkdirSync(join(next, 'codex-accounts', 'fresh'), { recursive: true })
  }
  const saved = `${old}/codex-accounts/a/home`
  const state = {
    codexManagedAccounts: [{ id: 'a', wslDistro: 'D', wslLinuxHomePath: saved }],
    claudeManagedAccounts: []
  }
  const store = {
    getSettings: () => state as never,
    updateSettings: (patch: object) => void Object.assign(state, patch)
  }
  return { home, old, next, saved, state, store }
}

/** Runs the script with `shims` first on PATH; no /usr/sbin, so macOS has no lsof unless shimmed. */
function runWith(home: string, shims: Record<string, string>): RunGuestScript {
  const bin = join(home, '.shims')
  mkdirSync(bin)
  for (const [name, body] of Object.entries(shims)) {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`)
    chmodSync(join(bin, name), 0o755)
  }
  return async (_distro, script) => {
    const result = spawnSync('bash', ['-c', script], {
      env: { HOME: home, PATH: `${bin}:/usr/bin:/bin` },
      encoding: 'utf8'
    })
    return { code: result.status, stdout: result.stdout }
  }
}

/** The second scan (after the rename) finds pid 4242, on either scan the guest has. */
function lateUser(onSecondScan = ''): Record<string, string> {
  const count =
    'n=$(cat "$HOME/.scans" 2>/dev/null || echo 0); n=$((n+1)); echo $n > "$HOME/.scans"'
  return {
    lsof: `${count}; if [ $n -ge 2 ]; then ${onSecondScan} echo 4242; fi`,
    grep: [
      'case "$*" in *"/environ"*)',
      `  ${count}; if [ $n -ge 2 ]; then ${onSecondScan} echo /proc/4242/environ; exit 0; fi ;;`,
      'esac',
      `exec ${real('grep')} "$@"`
    ].join('\n')
  }
}

describe('1.8.0/wsl-data-dir guards', () => {
  it('waits, and moves nothing, when it cannot check what uses the folder', async () => {
    const g = guest({ newExists: false })
    const noNulRecords = `case "$*" in *z*) exit 2 ;; esac; exec ${real('grep')} "$@"`
    const run = runWith(g.home, { grep: noNulRecords })
    expect((await moveWslDataDirs(g.store, run, () => {})).get('D')).toEqual({
      state: 'deferred',
      pids: []
    })
    expect(lstatSync(g.old).isDirectory()).toBe(true)
    expect(existsSync(g.next)).toBe(false)
    expect(g.state.codexManagedAccounts[0].wslLinuxHomePath).toBe(g.saved)
  })

  it('puts a merge back, unmerged, when a process starts using the folder during it', async () => {
    const g = guest({ newExists: true })
    expect(
      (await moveWslDataDirs(g.store, runWith(g.home, lateUser()), () => {})).get('D')
    ).toEqual({ state: 'deferred', pids: [4242] })
    expect(existsSync(join(g.old, 'codex-accounts', 'a', 'home', 'auth.json'))).toBe(true)
    expect(readdirSync(join(g.next, 'codex-accounts'))).toEqual(['fresh'])
    expect(existsSync(join(g.next, '..', '.agent-loft-data-dir-merge'))).toBe(false)
    expect(g.state.codexManagedAccounts[0].wslLinuxHomePath).toBe(g.saved)
  })

  it('reports failed, never nesting the folder, when the old name was made again before the move-back', async () => {
    const g = guest({ newExists: false })
    const recreate = `mkdir -p "$HOME/${LEGACY_WSL_DATA_DIR}";`
    const run = runWith(g.home, lateUser(recreate))
    expect((await moveWslDataDirs(g.store, run, () => {})).get('D')).toEqual({ state: 'failed' })
    expect(readdirSync(g.old)).toEqual([])
    expect(existsSync(join(g.next, 'codex-accounts', 'a', 'home', 'auth.json'))).toBe(true)
    expect(g.state.codexManagedAccounts[0].wslLinuxHomePath).toBe(g.saved)
  })

  it('refuses an old folder on another device, a mount point, and moves nothing', async () => {
    const g = guest({ newExists: true })
    const otherDevice = [
      'for a; do last=$a; done',
      `case "$last" in */${LEGACY_WSL_DATA_DIR}) echo 99; exit 0 ;; esac`,
      `exec ${real('stat')} "$@"`
    ].join('\n')
    const run = runWith(g.home, { stat: otherDevice, lsof: ':' })
    expect((await moveWslDataDirs(g.store, run, () => {})).get('D')).toEqual({ state: 'refused' })
    expect(existsSync(join(g.old, 'codex-accounts', 'a', 'home', 'auth.json'))).toBe(true)
    expect(readdirSync(join(g.next, 'codex-accounts'))).toEqual(['fresh'])
    expect(g.state.codexManagedAccounts[0].wslLinuxHomePath).toBe(g.saved)
  })
})
