import { describe, expect, it } from 'vitest'
import { sleepingAgentLaunchConfigBaseSchema } from './workspace-session-sleeping-agents'

describe('sleeping agent launch command', () => {
  it('renames the removed command in a stored 1.7.x launch command, once', () => {
    const parse = (agentCommand?: string) =>
      sleepingAgentLaunchConfigBaseSchema.parse({ agentCommand, agentArgs: '', agentEnv: {} })
        .agentCommand
    expect(parse('orca claude-teams')).toBe('agent-loft claude-teams')
    expect(parse('agent-loft claude-teams')).toBe('agent-loft claude-teams')
    expect(parse('orcaline run')).toBe('orcaline run')
    expect(parse(undefined)).toBeUndefined()
  })
})
