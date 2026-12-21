import { describe, expect, it } from 'vitest'
import { ResolvedSourceControlAiGenerationParams } from './git-params'
import { PrepareCodexForWslPaneParams } from '../accounts/agent-hooks-params'

describe('a 1.8.0 server reads the keys a 1.7.x client sends', () => {
  it('usesOrcaDefaultModel', () => {
    expect(
      ResolvedSourceControlAiGenerationParams.parse({
        agentId: 'a',
        model: 'm',
        usesOrcaDefaultModel: true
      })
    ).toMatchObject({ usesLoftDefaultModel: true })
  })

  it('orcaCodexHome', () => {
    expect(
      PrepareCodexForWslPaneParams.parse({ codexHome: '/c', orcaCodexHome: '/h', wslDistro: 'd' })
    ).toMatchObject({ loftCodexHome: '/h' })
  })
})
