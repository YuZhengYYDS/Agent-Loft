import { describe, expect, it } from 'vitest'
import { publishAgentLoftEnv } from './loft-env'

const exported = (): Record<string, string | undefined> => ({
  ORCA_PANE_KEY: 'pane',
  AGENT_LOFT_PANE_KEY: 'pane',
  ORCA_CLAUDE_PROFILE_POINTER: '/pointer',
  ORCA_AGENT_HOOK_TOKEN: 'secret',
  ORCA_COMPUTER_USE_SCK_SCREENSHOTS: '1',
  ORCA_COMPUTER_USE_SELF_RESPONSIBLE: '1',
  PATH: '/bin'
})

describe('publishAgentLoftEnv', () => {
  it('leaves terminals and agents on macOS no ORCA_* except names pinned binaries read', () => {
    const env = exported()
    publishAgentLoftEnv(env, 'darwin')
    expect(env).toEqual({
      AGENT_LOFT_PANE_KEY: 'pane',
      AGENT_LOFT_CLAUDE_PROFILE_POINTER: '/pointer',
      AGENT_LOFT_AGENT_HOOK_TOKEN: 'secret',
      ORCA_COMPUTER_USE_SCK_SCREENSHOTS: '1',
      ORCA_COMPUTER_USE_SELF_RESPONSIBLE: '1',
      PATH: '/bin'
    })
  })

  it('keeps both spellings on Windows, credentials only as ORCA_*', () => {
    const env = exported()
    publishAgentLoftEnv(env, 'win32')
    expect(env).toEqual({
      ...exported(),
      AGENT_LOFT_CLAUDE_PROFILE_POINTER: '/pointer'
    })
  })
})
