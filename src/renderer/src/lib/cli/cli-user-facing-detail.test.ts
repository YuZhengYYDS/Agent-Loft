import { afterEach, describe, expect, it } from 'vitest'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { formatCliUserFacingDetail } from './cli-user-facing-detail'

describe('formatCliUserFacingDetail', () => {
  afterEach(async () => {
    await setRendererUiLanguage('en')
  })

  it('localizes server-managed, AppImage, and WSL status details', async () => {
    await setRendererUiLanguage('zh-Hant')

    expect(
      formatCliUserFacingDetail(
        'CLI registration is managed on the Agent Loft server, not in the web browser.'
      )
    ).toBe('CLI 註冊由 Agent Loft 伺服器管理，而非在網頁瀏覽器中進行。')
    expect(
      formatCliUserFacingDetail(
        '/usr/local/bin/orca does not point to the current Agent Loft AppImage payload.'
      )
    ).toBe('/usr/local/bin/orca 未指向目前的 Agent Loft AppImage 內容。')
    expect(
      formatCliUserFacingDetail(
        'Ubuntu is no longer an installed WSL distro, so nothing is registered in it.'
      )
    ).toBe('Ubuntu 已不再是已安裝的 WSL 發行版，因此其中沒有任何註冊項目。')
    expect(
      formatCliUserFacingDetail(
        'WSL (Ubuntu) did not respond in time. It may still be starting; refresh to try again.'
      )
    ).toBe('WSL（Ubuntu）未在時限內回應。它可能仍在啟動中；請重新整理後再試一次。')
    expect(
      formatCliUserFacingDetail(
        "Error invoking remote method 'cli:installWsl': WslCliUnreachableError: WSL (Ubuntu) did not respond in time. It may still be starting; try again."
      )
    ).toBe('WSL（Ubuntu）未在時限內回應。它可能仍在啟動中；請再試一次。')
    expect(formatCliUserFacingDetail('Unknown CLI status detail')).toBe('Unknown CLI status detail')
  })

  it('localizes Agent Loft CLI registration prompts across terminal, WSL, and Windows shells', async () => {
    await setRendererUiLanguage('zh-Hant')

    expect(
      formatCliUserFacingDetail(
        'Register /usr/local/bin/agent-loft to use Agent Loft from the terminal.'
      )
    ).toBe('註冊 /usr/local/bin/agent-loft 以從終端機使用 Agent Loft。')
    expect(
      formatCliUserFacingDetail('Register /usr/local/bin/agent-loft to use Agent Loft from WSL.')
    ).toBe('註冊 /usr/local/bin/agent-loft 以從 WSL 使用 Agent Loft。')
    expect(
      formatCliUserFacingDetail(
        'Register C:\\Program Files\\Agent Loft\\agent-loft.cmd to use Agent Loft from Command Prompt or PowerShell.'
      )
    ).toBe(
      '註冊 C:\\Program Files\\Agent Loft\\agent-loft.cmd 以從命令提示字元或 PowerShell 使用 Agent Loft。'
    )
  })
})
