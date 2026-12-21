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
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { LEGACY_WSL_DATA_DIR } from '../../shared/legacy/orca-persisted-names'
import { LOFT_WSL_DATA_DIR } from '../../shared/loft-persisted-names'
import { moveWslDataDirs, type RunGuestScript } from './wsl-data-dir-move'
import { holdWslLaunchesDuring } from './wsl-data-dir-move-hold'
import { runAsWslLaunchUserAct } from '../wsl/discovery/wsl-background-exec-gate'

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

  // GNU mv -T replaces an empty folder at its target; this shim does the same on any host.
  const gnuMv = [
    'if [ "$1" = --version ]; then echo "mv (GNU coreutils)"; exit 0; fi',
    'if [ "$1" = -T ]; then shift; if [ -d "$2" ] && [ -z "$(ls -A "$2")" ]; then rmdir "$2"; fi',
    '  [ -e "$2" ] && exit 1; exec /bin/mv "$1" "$2"; fi',
    'exec /bin/mv "$@"'
  ].join('\n')

  it.each([
    ['the host mv', {}],
    ['a GNU mv with -T', { mv: gnuMv }]
  ])(
    'reports failed, never nesting or replacing the folder, when the old name was made again before the move-back (%s)',
    async (_name, mv) => {
      const g = guest({ newExists: false })
      const recreate = `mkdir -p "$HOME/${LEGACY_WSL_DATA_DIR}";`
      const run = runWith(g.home, { ...lateUser(recreate), ...mv })
      expect((await moveWslDataDirs(g.store, run, () => {})).get('D')).toEqual({ state: 'failed' })
      expect(readdirSync(g.old)).toEqual([])
      expect(existsSync(join(g.next, 'codex-accounts', 'a', 'home', 'auth.json'))).toBe(true)
      expect(g.state.codexManagedAccounts[0].wslLinuxHomePath).toBe(g.saved)
    }
  )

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
  it('refuses an old folder that is a mount point on the same device', async () => {
    const g = guest({ newExists: true })
    const mounted = `case "$*" in *"/${LEGACY_WSL_DATA_DIR}") exit 0 ;; esac; exit 1`
    const run = runWith(g.home, { mountpoint: mounted, lsof: ':' })
    expect((await moveWslDataDirs(g.store, run, () => {})).get('D')).toEqual({ state: 'refused' })
    expect(existsSync(join(g.old, 'codex-accounts', 'a', 'home', 'auth.json'))).toBe(true)
    expect(g.state.codexManagedAccounts[0].wslLinuxHomePath).toBe(g.saved)
  })

  it('finishes a merge that crashed with the old folder staged', async () => {
    const g = guest({ newExists: true })
    const stage = join(g.next, '..', '.agent-loft-data-dir-merge')
    renameSync(g.old, stage)
    const run = runWith(g.home, { lsof: ':' })
    expect((await moveWslDataDirs(g.store, run, () => {})).get('D')).toEqual({
      state: 'moved',
      home: g.home
    })
    expect(existsSync(stage)).toBe(false)
    expect(readdirSync(join(g.next, 'codex-accounts')).sort()).toEqual(['a', 'fresh'])
    expect(lstatSync(g.old).isFile()).toBe(true)
  })

  it('merges a staged folder into an old folder made again meanwhile, then moves both', async () => {
    const g = guest({ newExists: true })
    const stage = join(g.next, '..', '.agent-loft-data-dir-merge')
    renameSync(g.old, stage)
    mkdirSync(join(g.old, 'codex-accounts', 'late', 'home'), { recursive: true })
    writeFileSync(join(g.old, 'codex-accounts', 'late', 'home', 'auth.json'), '{"l":1}')
    const run = runWith(g.home, { lsof: ':' })
    expect((await moveWslDataDirs(g.store, run, () => {})).get('D')).toEqual({
      state: 'moved',
      home: g.home
    })
    expect(existsSync(stage)).toBe(false)
    expect(readdirSync(join(g.next, 'codex-accounts')).sort()).toEqual(['a', 'fresh', 'late'])
    expect(readFileSync(join(g.next, 'codex-accounts', 'a', 'home', 'auth.json'), 'utf8')).toBe(
      '{}'
    )
  })

  it('keeps both clashing copies, under separate names, when a stage and a re-made old folder clash', async () => {
    const g = guest({ newExists: true })
    const stage = join(g.next, '..', '.agent-loft-data-dir-merge')
    writeFileSync(join(g.old, 'bridge.ps1'), 'staged')
    renameSync(g.old, stage)
    mkdirSync(g.old)
    writeFileSync(join(g.old, 'bridge.ps1'), 'late')
    writeFileSync(join(g.next, 'bridge.ps1'), 'new')
    const run = runWith(g.home, { lsof: ':' })
    expect((await moveWslDataDirs(g.store, run, () => {})).get('D')).toEqual({
      state: 'moved',
      home: g.home
    })
    const keptRoot = join(g.next, 'moved-from-1.7')
    const kept = readdirSync(keptRoot).map((dir) =>
      readFileSync(join(keptRoot, dir, 'orca', 'bridge.ps1'), 'utf8')
    )
    expect(kept.sort()).toEqual(['late', 'staged'])
    expect(readFileSync(join(g.next, 'bridge.ps1'), 'utf8')).toBe('new')
    expect(existsSync(join(g.next, 'codex-accounts', 'a', 'home', 'auth.json'))).toBe(true)
  })

  it('holds a passive WSL restore until the pass on its distro ends', async () => {
    let release = (): void => {}
    const pass = holdWslLaunchesDuring(
      'Ubuntu',
      () => new Promise<void>((resolve) => (release = resolve))
    )
    let restored = false
    const restore = runAsWslLaunchUserAct(
      { isWsl: true, passiveRestore: true, distro: 'ubuntu' },
      async () => void (restored = true)
    )
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(restored).toBe(false)
    release()
    await Promise.all([pass, restore])
    expect(restored).toBe(true)
  })
})
