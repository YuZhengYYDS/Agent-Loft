import { describe, expect, it } from 'vitest'
import { rewriteClientCommand } from './legacy-client-command'

describe('rewriteClientCommand', () => {
  it('renames what a 1.7.1 client sends for Agent Teams on a Linux server', () => {
    expect(rewriteClientCommand('orca claude-teams')).toBe('agent-loft claude-teams')
    expect(rewriteClientCommand('orca-ide claude-teams --x')).toBe('agent-loft claude-teams --x')
    expect(rewriteClientCommand('cd /w && orca claude-teams')).toBe(
      'cd /w && agent-loft claude-teams'
    )
  })

  it('leaves other commands and undefined alone', () => {
    expect(rewriteClientCommand('claude --resume orca')).toBe('claude --resume orca')
    expect(rewriteClientCommand(undefined)).toBeUndefined()
  })
})
