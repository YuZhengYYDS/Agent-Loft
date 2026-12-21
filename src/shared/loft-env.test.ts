import { describe, expect, it } from 'vitest'
import {
  LEGACY_PANE_ENV_NAMES,
  LEGACY_SERVE_RUNTIME_ENV_NAMES,
  LEGACY_WINDOWS_HOOK_ENV_NAMES
} from './legacy/orca-persisted-names'
import { adoptAgentLoftEnv, publishAgentLoftEnv } from './loft-env'

const OLD_PANE = LEGACY_PANE_ENV_NAMES.AGENT_LOFT_PANE_KEY
const OLD_TOKEN = LEGACY_WINDOWS_HOOK_ENV_NAMES.AGENT_LOFT_AGENT_HOOK_TOKEN
const OLD_USER_DATA = LEGACY_SERVE_RUNTIME_ENV_NAMES.AGENT_LOFT_USER_DATA

describe('publishAgentLoftEnv', () => {
  const env = (): Record<string, string | undefined> => ({
    AGENT_LOFT_PANE_KEY: 'pane',
    AGENT_LOFT_AGENT_HOOK_TOKEN: 'secret',
    AGENT_LOFT_CLAUDE_PROFILE_POINTER: '/pointer',
    PATH: '/bin'
  })

  it('adds no old names on macOS', () => {
    const next = env()
    publishAgentLoftEnv(next, 'darwin')
    expect(next).toEqual(env())
  })

  it('adds the old names upstream Windows helpers read, and only those', () => {
    const next = env()
    publishAgentLoftEnv(next, 'win32')
    expect(next).toEqual({ ...env(), [OLD_PANE]: 'pane', [OLD_TOKEN]: 'secret' })
  })
})

describe('adoptAgentLoftEnv', () => {
  it('gives a process started in a 1.7.0 pane the new names; a set new name wins', () => {
    const next: Record<string, string | undefined> = { [OLD_PANE]: 'old', [OLD_TOKEN]: 'old-token' }
    next.AGENT_LOFT_AGENT_HOOK_TOKEN = 'new-token'
    adoptAgentLoftEnv(next, 'darwin')
    expect(next.AGENT_LOFT_PANE_KEY).toBe('old')
    expect(next.AGENT_LOFT_AGENT_HOOK_TOKEN).toBe('new-token')
  })

  it('takes the serve names a CLI passes for a 1.7.x runtime and keeps them out of panes', () => {
    const next: Record<string, string | undefined> = { [OLD_USER_DATA]: '/profile' }
    adoptAgentLoftEnv(next, 'darwin')
    expect(next).toEqual({ AGENT_LOFT_USER_DATA: '/profile' })
  })

  it('takes the activation root a 1.7.x client launched this server with, then drops the old names', () => {
    const next: Record<string, string | undefined> = {
      ORCA_ORCAD_MANAGED_ACTIVATION_ROOT: '/act',
      ORCA_WSL_ORCAD_HOST: '1',
      AGENT_LOFT_LOFTD_IDLE_TIMEOUT_MS: '300000',
      ORCA_ORCAD_IDLE_TIMEOUT_MS: '60000'
    }
    adoptAgentLoftEnv(next, 'darwin')
    expect(next).toEqual({
      AGENT_LOFT_LOFTD_MANAGED_ACTIVATION_ROOT: '/act',
      AGENT_LOFT_WSL_LOFTD_HOST: '1',
      AGENT_LOFT_LOFTD_IDLE_TIMEOUT_MS: '300000'
    })
  })
})
