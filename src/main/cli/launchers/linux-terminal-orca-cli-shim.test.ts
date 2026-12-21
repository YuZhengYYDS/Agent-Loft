import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ensureLinuxTerminalLoftCliShimDir } from './linux-terminal-orca-cli-shim'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function writeExecutable(path: string, body: string): void {
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`, { mode: 0o755 })
}

function createShimFixture() {
  const root = mkdtempSync(join(tmpdir(), 'orca-cli-shim-'))
  roots.push(root)
  const resourcesPath = join(root, 'resources')
  mkdirSync(join(resourcesPath, 'bin'), { recursive: true })
  writeExecutable(join(resourcesPath, 'bin', 'agent-loft'), 'echo "cli $*"')
  // An AppImage mount puts its Electron binary, also named agent-loft, on the inherited PATH.
  const appDir = join(root, 'appdir')
  mkdirSync(appDir)
  writeExecutable(join(appDir, 'agent-loft'), 'echo gui; exit 133')

  const options = { userDataPath: join(root, 'userData'), resourcesPath, appImagePath: null }
  const shimDir = ensureLinuxTerminalLoftCliShimDir(options)
  if (!shimDir) {
    throw new Error('shim dir was not created')
  }
  const env = { ...process.env, PATH: `${shimDir}:${appDir}:/usr/bin:/bin` }
  const run = (command: string) => execFileSync('bash', ['-c', command], { env }).toString()
  return { options, shimDir, run }
}

describe.skipIf(process.platform === 'win32')('ensureLinuxTerminalLoftCliShimDir', () => {
  it('routes agent-loft to the CLI ahead of a same-named GUI binary and republishes nothing', () => {
    const { options, shimDir, run } = createShimFixture()
    expect(run('agent-loft claude-teams --x')).toBe('cli claude-teams --x\n')

    const inode = () => statSync(join(shimDir, 'agent-loft')).ino
    const before = inode()
    expect(ensureLinuxTerminalLoftCliShimDir(options)).toBe(shimDir)
    expect(inode()).toBe(before)
  })

  it('removes the shims 1.7.x left under the old names and restores a deleted shim dir', () => {
    const { options, shimDir, run } = createShimFixture()
    for (const old of ['orca', 'orca-ide']) {
      writeExecutable(join(shimDir, old), 'echo older')
    }
    expect(ensureLinuxTerminalLoftCliShimDir(options)).toBe(shimDir)
    expect(readdirSync(shimDir)).toEqual(['agent-loft'])

    rmSync(shimDir, { recursive: true })
    expect(ensureLinuxTerminalLoftCliShimDir(options)).toBe(shimDir)
    expect(run('agent-loft claude-teams')).toBe('cli claude-teams\n')
  })
})
