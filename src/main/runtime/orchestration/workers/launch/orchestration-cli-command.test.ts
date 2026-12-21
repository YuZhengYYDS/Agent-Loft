import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  getAppEnvironment,
  hasAppEnvironment,
  setAppEnvironment,
  type AppEnvironment
} from '../../../../../shared/app-lifecycle/app-environment'
import {
  isWslOrchestrationTerminal,
  localOrchestrationCliCommand,
  resolveRuntimeTerminalOrchestrationCliTarget,
  resolveTerminalOrchestrationCliCommand
} from './orchestration-cli-command'

const APP_ENV_SLOT = Symbol.for('orca.host.appEnvironment')
let originalAppEnv: AppEnvironment | null = null

beforeEach(() => {
  originalAppEnv = hasAppEnvironment() ? getAppEnvironment() : null
})

afterEach(() => {
  if (originalAppEnv) {
    setAppEnvironment(originalAppEnv)
  } else {
    Reflect.deleteProperty(globalThis, APP_ENV_SLOT)
  }
})

const baseAppEnv = (): AppEnvironment =>
  originalAppEnv ?? {
    getPath: () => '/tmp',
    getAppPath: () => '/tmp',
    getVersion: () => '0.0.0-test',
    isPackaged: () => true,
    onWillQuit: () => {},
    exit: () => {},
    getAppMetrics: () => []
  }

describe('orchestration CLI command resolution', () => {
  it('names agent-loft everywhere except a dev build', () => {
    expect(resolveTerminalOrchestrationCliCommand({ runtimeCliCommand: undefined })).toBe(
      'agent-loft'
    )
    expect(resolveTerminalOrchestrationCliCommand({ runtimeCliCommand: 'orca-dev' })).toBe(
      'orca-dev'
    )
    setAppEnvironment({ ...baseAppEnv(), isPackaged: () => true })
    expect(localOrchestrationCliCommand('linux')).toBe('agent-loft')
  })

  it('detects WSL panes by flag, project runtime and UNC path', () => {
    const base = { connectionId: null, worktreeId: 'repo::/home/alice/repo' }
    expect(isWslOrchestrationTerminal({ ...base, isWsl: true })).toBe(true)
    expect(isWslOrchestrationTerminal({ ...base, isWsl: false })).toBe(false)
    expect(isWslOrchestrationTerminal({ ...base, isWsl: true, connectionId: 'ssh-1' })).toBe(false)
    expect(
      isWslOrchestrationTerminal({
        connectionId: null,
        isWsl: null,
        worktreeId: 'repo::\\\\wsl.localhost\\Ubuntu\\home\\alice\\repo'
      })
    ).toBe(true)
  })

  it('keeps a WSL pane off the host managed launcher path', () => {
    setAppEnvironment({
      ...baseAppEnv(),
      isPackaged: () => true,
      getCliLauncherPath: () => 'C:\\Agent Loft\\resources\\bin\\agent-loft.exe'
    })
    const target = (isWsl: boolean, connectionId: string | null = null) =>
      resolveRuntimeTerminalOrchestrationCliTarget('term_1', {
        resolvePtyId: () => 'pty',
        getPty: () => ({ connectionId, isWsl, worktreeId: 'repo::C:\\repo' }) as never,
        getProjectRuntime: () => undefined
      })
    expect(target(true).managedTerminal).toBeUndefined()
    expect(target(false).managedTerminal).toBe(true)
    expect(target(false, 'ssh-1').managedTerminal).toBe(true)
  })
})
