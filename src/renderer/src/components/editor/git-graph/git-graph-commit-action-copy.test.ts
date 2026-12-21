import { afterEach, describe, expect, it } from 'vitest'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { gitGraphActionMessage } from './git-graph-commit-action-copy'

describe('gitGraphActionMessage', () => {
  afterEach(async () => {
    await setRendererUiLanguage('en')
  })

  it('maps both Agent Loft and legacy Agent Loft branch creation failures to localized Agent Loft copy', async () => {
    const newError =
      "Agent Loft couldn't create the branch. Check this repository in a terminal, then try again."
    const legacyError =
      "Agent Loft couldn't create the branch. Check this repository in a terminal, then try again."

    expect(gitGraphActionMessage({ outcome: 'refused', message: newError })).toBe(newError)
    expect(gitGraphActionMessage({ outcome: 'refused', message: legacyError })).toBe(newError)
    expect(
      gitGraphActionMessage({
        outcome: 'refused',
        message: `Error invoking remote method 'git:createBranch': Error: ${legacyError}`
      })
    ).toBe(newError)

    await setRendererUiLanguage('zh-Hant')

    const expectedZhHant = 'Agent Loft 無法建立分支。請在終端機中檢查此儲存庫，然後重試。'
    expect(gitGraphActionMessage({ outcome: 'refused', message: newError })).toBe(expectedZhHant)
    expect(gitGraphActionMessage({ outcome: 'refused', message: legacyError })).toBe(expectedZhHant)
    expect(
      gitGraphActionMessage({
        outcome: 'refused',
        message: `Error invoking remote method 'git:createBranch': Error: ${newError}`
      })
    ).toBe(expectedZhHant)
  })
})
