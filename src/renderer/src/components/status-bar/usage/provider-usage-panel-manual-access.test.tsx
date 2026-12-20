// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { i18n } from '@/i18n/i18n'
import fr from '@/i18n/locales/fr.json'
import zh from '@/i18n/locales/zh.json'
import zhHant from '@/i18n/locales/zh-Hant.json'
import { TranslationScopeProvider } from '@/i18n/translation-scope-provider'
import { hostRpcErrorText } from '@/lib/host-copy/host-copy-text'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { ProviderPanel } from './provider-usage-panel'

let previousLanguage: string
let previousZhBundle: Record<string, unknown> | undefined
let previousZhHantBundle: Record<string, unknown> | undefined
let previousFrBundle: Record<string, unknown> | undefined

async function selectLanguage(language: string): Promise<void> {
  await act(async () => {
    await i18n.changeLanguage(language)
  })
}

beforeEach(async () => {
  previousLanguage = i18n.language
  previousZhBundle = structuredClone(i18n.getResourceBundle('zh', 'translation'))
  previousZhHantBundle = structuredClone(i18n.getResourceBundle('zh-Hant', 'translation'))
  previousFrBundle = structuredClone(i18n.getResourceBundle('fr', 'translation'))
  i18n.addResourceBundle('zh', 'translation', zh)
  i18n.addResourceBundle('zh-Hant', 'translation', zhHant)
  i18n.addResourceBundle('fr', 'translation', fr)
  await selectLanguage('en')
})

afterEach(async () => {
  cleanup()
  for (const [locale, previous] of [
    ['zh', previousZhBundle],
    ['zh-Hant', previousZhHantBundle],
    ['fr', previousFrBundle]
  ] as const) {
    i18n.removeResourceBundle(locale, 'translation')
    if (previous) {
      i18n.addResourceBundle(locale, 'translation', previous)
    }
  }
  await selectLanguage(previousLanguage)
})

describe('ProviderPanel manual-access localization', () => {
  it('renders Claude manual-access error reactively in en, zh, zh-Hant, and fallback', async () => {
    const claudeError: ProviderRateLimits = {
      provider: 'claude',
      status: 'error',
      session: null,
      weekly: null,
      updatedAt: 1,
      error: 'Manual access required. Open Claude to check this account.',
      usageMetadata: { failureKind: 'keychain-unavailable' }
    }
    const { container } = render(
      <TranslationScopeProvider>
        <ProviderPanel p={claudeError} />
      </TranslationScopeProvider>
    )
    expect(container.textContent).toContain('Manual access required')
    expect(container.textContent).toContain(
      'Manual access required. Open Claude to check this account.'
    )

    await selectLanguage('zh')
    expect(container.textContent).toContain('需要手动授权')
    expect(container.textContent).toContain('需要手动授权。请打开 Claude 以检查此账户。')

    await selectLanguage('zh-Hant')
    expect(container.textContent).toContain('需要手動授權')
    expect(container.textContent).toContain('需要手動授權。請開啟 Claude 以檢查這個帳戶。')

    await selectLanguage('fr')
    expect(container.textContent).toContain('Manual access required')
    expect(container.textContent).toContain(
      'Manual access required. Open Claude to check this account.'
    )
  })

  it('localizes Cursor manual-access message even when cached usage windows are visible', async () => {
    const cursorStale: ProviderRateLimits = {
      provider: 'cursor',
      status: 'error',
      session: { usedPercent: 30, windowMinutes: 300, resetsAt: null, resetDescription: null },
      weekly: null,
      updatedAt: 1,
      error: 'Manual access required. Refresh Cursor usage to request access.',
      usageMetadata: { failureKind: 'keychain-unavailable' }
    }
    const { container } = render(
      <TranslationScopeProvider>
        <ProviderPanel p={cursorStale} />
      </TranslationScopeProvider>
    )
    expect(container.textContent).toContain(
      'Manual access required. Refresh Cursor usage to request access.'
    )

    await selectLanguage('zh')
    expect(container.textContent).toContain('需要手动授权。请刷新 Cursor 用量以请求访问权限。')

    await selectLanguage('zh-Hant')
    expect(container.textContent).toContain('需要手動授權。請重新整理 Cursor 用量以請求存取權限。')
  })

  it('localizes Antigravity unavailable manual-access copy and hostRpcErrorText', async () => {
    const message = 'Manual access required. Read the current Antigravity account to request access.'
    const antigravityUnavailable: ProviderRateLimits = {
      provider: 'antigravity',
      status: 'unavailable',
      session: null,
      weekly: null,
      updatedAt: 1,
      error: message,
      usageMetadata: { failureKind: 'keychain-unavailable' }
    }
    const rpcError = new RuntimeRpcCallError({
      id: '1',
      ok: false,
      error: { code: 'runtime_error', message }
    })

    const { container } = render(
      <TranslationScopeProvider>
        <ProviderPanel p={antigravityUnavailable} />
      </TranslationScopeProvider>
    )
    expect(container.textContent).toContain(message)
    expect(hostRpcErrorText(rpcError)).toBe(message)

    await selectLanguage('zh')
    expect(container.textContent).toContain(
      '需要手动授权。请读取当前 Antigravity 账户以请求访问权限。'
    )
    expect(hostRpcErrorText(rpcError)).toBe(
      '需要手动授权。请读取当前 Antigravity 账户以请求访问权限。'
    )

    await selectLanguage('zh-Hant')
    expect(container.textContent).toContain(
      '需要手動授權。請讀取目前的 Antigravity 帳戶以請求存取權限。'
    )
    expect(hostRpcErrorText(rpcError)).toBe(
      '需要手動授權。請讀取目前的 Antigravity 帳戶以請求存取權限。'
    )

    await selectLanguage('fr')
    expect(container.textContent).toContain(message)
    expect(hostRpcErrorText(rpcError)).toBe(message)
  })
})
