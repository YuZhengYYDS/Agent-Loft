import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  resolveCompatibilityCliCommand,
  resolvePackagedWindowsCompatibilityCommand
} from './runtime-compatibility'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('resolvePackagedWindowsCompatibilityCommand', () => {
  it('names agent-loft even for a surviving 1.7.x pane that still publishes the removed launcher', () => {
    vi.stubEnv('AGENT_LOFT_WINDOWS_PACKAGED_CLI_LAUNCHER', '1')
    vi.stubEnv('AGENT_LOFT_CLI_COMMAND', 'C:\\Program Files\\Agent Loft\\resources\\bin\\orca.exe')
    expect(resolvePackagedWindowsCompatibilityCommand()).toBe('agent-loft')
  })
})

describe('resolveCompatibilityCliCommand', () => {
  it('names a dev launcher path as orca-dev', () => {
    vi.stubEnv('AGENT_LOFT_CLI_COMMAND', '/home/alice/orca/out/orca-dev')
    expect(resolveCompatibilityCliCommand()).toBe('orca-dev')
  })
})
