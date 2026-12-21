import { afterEach, expect, it } from 'vitest'
import { setAppEnvironment, type AppEnvironment } from '../app-lifecycle/app-environment'
import { hostCliCommand } from './host-cli-command'

// Shared test workers keep globals between files, so put back whatever environment was installed.
const SLOT = Symbol.for('orca.host.appEnvironment')
const slot = globalThis as unknown as Record<symbol, AppEnvironment | null | undefined>
const installed = slot[SLOT]
afterEach(() => {
  slot[SLOT] = installed
})

it('names agent-loft, or the launcher a headless host published', () => {
  slot[SLOT] = null
  expect(hostCliCommand()).toBe('agent-loft')
  setAppEnvironment({
    isPackaged: () => true,
    getCliLauncherPath: () => 'C:\\Users\\me\\.agent-loft\\cli\\bin\\agent-loft.exe'
  } as unknown as AppEnvironment)
  expect(hostCliCommand()).toBe('agent-loft')
})
