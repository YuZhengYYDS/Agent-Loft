import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { setAppEnvironment, type AppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { resolveProviderExecPath } from './provider-exec-path'

const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

function slot(...binaries: string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'loftd-slot-'))
  dirs.push(dir)
  mkdirSync(join(dir, 'bin'))
  for (const name of binaries) {
    writeFileSync(join(dir, 'bin', name), '')
  }
  return dir
}

/** A server runs from its slot with no Electron resources directory. */
function serveFrom(dir: string): string {
  setAppEnvironment({ isPackaged: () => true, getAppPath: () => dir } as unknown as AppEnvironment)
  return resolveProviderExecPath('linux')
}

it('finds the provider launcher in a 1.8.0 slot and in a 1.7.x slot', () => {
  expect(process.resourcesPath).toBeUndefined()
  const current = slot('agent-loft-provider-exec')
  expect(serveFrom(current)).toBe(join(current, 'bin', 'agent-loft-provider-exec'))
  const legacy = slot('orca-provider-exec')
  expect(serveFrom(legacy)).toBe(join(legacy, 'bin', 'orca-provider-exec'))
})
