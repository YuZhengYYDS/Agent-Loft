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

it('names the CLI each build ships, preferring the launcher a headless host published', () => {
  slot[SLOT] = null
  // Windows is not renamed in 1.7.0: this tree ships orca.cmd, and only macOS has agent-loft.
  expect(hostCliCommand('win32')).toBe('orca')
  expect(hostCliCommand('darwin')).toBe('agent-loft')
  setAppEnvironment({
    isPackaged: () => true,
    getCliLauncherPath: () => 'C:\\Users\\me\\.orca\\cli\\bin\\orca.exe'
  } as unknown as AppEnvironment)
  expect(hostCliCommand('win32')).toBe('orca')
})
