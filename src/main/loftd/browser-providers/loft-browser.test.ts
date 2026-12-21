import { expect, it, vi } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  installedElectronCandidates,
  resolveInstalledElectronExecutable,
  resolveLoftdBrowserProvider
} from './loftd-browser-provider'

const launched = vi.hoisted(() => vi.fn())
vi.mock('./chromium/external-chromium-browser-process', () => ({
  ExternalChromiumBrowserProcess: class {
    constructor(driver: string, launch: unknown) {
      launched(driver, launch)
    }
    async start() {}
  }
}))

it('uses only configured Chromium on macOS and never launches the old desktop', async () => {
  const candidates = installedElectronCandidates('darwin', '/fixture', {})
  expect(candidates).toEqual([])
  const userDataPath = await mkdtemp(join(tmpdir(), 'browser-test-'))
  try {
    const options = {
      userDataPath,
      resolveInstalledElectronExecutable: () => resolveInstalledElectronExecutable(candidates),
      resolveAgentBrowserBinary: () => '/mock/driver'
    }
    for (const path of ['', join(userDataPath, 'missing'), process.execPath]) {
      const result = await resolveLoftdBrowserProvider({
        ...options,
        environment: { AGENT_LOFT_BROWSER_EXECUTABLE: path }
      })
      expect(result?.kind ?? null).toBe(path === process.execPath ? 'chromium' : null)
    }
    expect(launched).toHaveBeenCalledTimes(1)
    expect(launched).toHaveBeenCalledWith('/mock/driver', {
      executablePath: process.execPath,
      provider: 'chromium'
    })
  } finally {
    await rm(userDataPath, { recursive: true, force: true })
  }
})
