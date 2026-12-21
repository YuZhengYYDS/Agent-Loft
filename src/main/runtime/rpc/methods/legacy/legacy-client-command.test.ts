import { describe, expect, it } from 'vitest'
import { rewriteClientCommand } from './legacy-client-command'

describe('rewriteClientCommand', () => {
  it('renames what a 1.7.1 client sends for Agent Teams on a Linux server', () => {
    expect(rewriteClientCommand('orca claude-teams')).toBe('agent-loft claude-teams')
    expect(rewriteClientCommand('orca-ide claude-teams --x')).toBe('agent-loft claude-teams --x')
  })

  it.each([
    'agent-loft claude-teams',
    "claude 'Compare with upstream.\norca is the project we forked'",
    "codex 'Read the notes (orca is upstream)'",
    "claude 'fix the build; orca users report it too'",
    'agent-loft terminal create --command "orca job.inp"',
    'orca job.inp',
    'orca claude-teamsx',
    'cd /w && orca claude-teams'
  ])('leaves %s byte for byte', (command) => {
    expect(rewriteClientCommand(command)).toBe(command)
  })

  it('passes undefined through', () => {
    expect(rewriteClientCommand(undefined)).toBeUndefined()
  })
})
