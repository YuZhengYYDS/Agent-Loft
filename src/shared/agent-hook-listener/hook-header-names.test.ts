import { describe, expect, it } from 'vitest'
import { mergeAgentHookRequestHeaders } from './hook-envelope'
import { hookHeaderPair, readHookHeaderValue, readHookTokenHeader } from './hook-header-names'

const PACKED = Buffer.from(
  ['pane-1', 'tab-1', 'launch-1', 'wt-1', 'dev', '3'].join('\x1f')
).toString('base64')

describe('hook headers keep their pre-1.8.0 names readable', () => {
  it('reads the token and the packed metadata under either prefix', () => {
    expect(readHookTokenHeader({ 'x-orca-agent-hook-token': 'old' })).toBe('old')
    expect(readHookTokenHeader({ 'x-loft-agent-hook-token': 'new' })).toBe('new')
    for (const prefix of ['x-orca-', 'x-loft-']) {
      expect(
        mergeAgentHookRequestHeaders(
          { hook_event_name: 'Stop' },
          {
            [`${prefix}agent-hook-meta-encoding`]: 'base64',
            [`${prefix}agent-hook-meta`]: PACKED,
            [`${prefix}agent-process`]: 'claude'
          }
        )
      ).toMatchObject({
        paneKey: 'pane-1',
        tabId: 'tab-1',
        launchToken: 'launch-1',
        worktreeId: 'wt-1',
        agentProcess: 'claude'
      })
    }
  })

  it('reads the decision header under either prefix', () => {
    expect(readHookHeaderValue({ 'x-orca-hook-decision': 'a' }, 'hook-decision')).toBe('a')
    expect(readHookHeaderValue({ 'x-loft-hook-decision': 'b' }, 'hook-decision')).toBe('b')
  })

  it('answers a plugin under both spellings', () => {
    expect(hookHeaderPair('tool-hooks', '1')).toEqual({
      'x-loft-tool-hooks': '1',
      'x-orca-tool-hooks': '1'
    })
  })
})
