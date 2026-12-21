import { describe, expect, it } from 'vitest'
import { getInheritedAgentSessionStampEnvKeysToDelete } from './pi-agent'

const EXPECTED_HOST_CREDENTIAL_KEYS = [
  'AGENT_LOFT_AZURE_DEVOPS_TOKEN',
  'AGENT_LOFT_AZURE_DEVOPS_PAT',
  'AGENT_LOFT_AZURE_DEVOPS_ACCESS_TOKEN',
  'AGENT_LOFT_GITEA_TOKEN',
  'AGENT_LOFT_BITBUCKET_ACCESS_TOKEN',
  'AGENT_LOFT_BITBUCKET_API_TOKEN'
] as const

describe('getInheritedAgentSessionStampEnvKeysToDelete', () => {
  it('includes all Agent Loft host credential keys unless overridden in spawnEnv', () => {
    const defaultDeletions = getInheritedAgentSessionStampEnvKeysToDelete(undefined)
    for (const key of EXPECTED_HOST_CREDENTIAL_KEYS) {
      expect(defaultDeletions).toContain(key)
    }

    const withOverride = getInheritedAgentSessionStampEnvKeysToDelete({
      AGENT_LOFT_AZURE_DEVOPS_TOKEN: 'explicit-value'
    })
    expect(withOverride).not.toContain('AGENT_LOFT_AZURE_DEVOPS_TOKEN')
    expect(withOverride).toContain('AGENT_LOFT_AZURE_DEVOPS_PAT')
    expect(withOverride).toContain('AGENT_LOFT_GITEA_TOKEN')
  })
})
