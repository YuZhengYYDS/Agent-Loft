import { describe, expect, it } from 'vitest'
import { pluginInstallErrorMessage } from './plugin-error-presentation'

describe('pluginInstallErrorMessage', () => {
  it('explains a reserved plugin name instead of a generic git failure', () => {
    const message = pluginInstallErrorMessage(
      new Error('Plugin id "github.x" is reserved for official Agent Loft plugins')
    )
    expect(message).toContain('reserved for official Agent Loft plugins')
    expect(message).not.toContain('Git revision')
  })
})
