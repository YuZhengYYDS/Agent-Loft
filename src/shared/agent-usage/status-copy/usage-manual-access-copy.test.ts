import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { createLoftI18n, type LoftI18n } from '../../i18n/loft-i18n-instance'
import {
  formatRateLimitUserFacingError,
  getKnownRateLimitErrorKey
} from './rate-limit-user-facing-error'
import {
  getProviderUsageErrorMessage,
  getProviderUsageStatusLabel,
  type UsageStatusCopySource
} from './usage-error-copy'

type ManualAccessCase = {
  provider: 'claude' | 'cursor' | 'antigravity'
  key: string
  en: string
  zh: string
  zhHant: string
  hostFiles: string[]
}

const CASES: ManualAccessCase[] = [
  {
    provider: 'claude',
    key: 'auto.lib.rateLimits.errors.claudeManualAccessRequired',
    en: 'Manual access required. Open Claude to check this account.',
    zh: '需要手动授权。请打开 Claude 以检查此账户。',
    zhHant: '需要手動授權。請開啟 Claude 以檢查這個帳戶。',
    hostFiles: ['../../../main/rate-limits/providers/claude/claude-active-usage-fetch.ts']
  },
  {
    provider: 'cursor',
    key: 'auto.lib.rateLimits.errors.cursorManualAccessRequired',
    en: 'Manual access required. Refresh Cursor usage to request access.',
    zh: '需要手动授权。请刷新 Cursor 用量以请求访问权限。',
    zhHant: '需要手動授權。請重新整理 Cursor 用量以請求存取權限。',
    hostFiles: [
      '../../../main/rate-limits/providers/cursor/cursor-auth.ts',
      '../../../main/rate-limits/providers/cursor/cursor-windows-safe-storage.ts'
    ]
  },
  {
    provider: 'antigravity',
    key: 'auto.lib.rateLimits.errors.antigravityManualAccessRequired',
    en: 'Manual access required. Read the current Antigravity account to request access.',
    zh: '需要手动授权。请读取当前 Antigravity 账户以请求访问权限。',
    zhHant: '需要手動授權。請讀取目前的 Antigravity 帳戶以請求存取權限。',
    hostFiles: [
      '../../../main/rate-limits/providers/antigravity/antigravity-usage-credential-gate.ts',
      '../../../main/antigravity/native-macos-credentials.ts'
    ]
  }
]

const LABEL_BY_LOCALE = {
  en: 'Manual access required',
  zh: '需要手动授权',
  'zh-Hant': '需要手動授權'
} as const

function readCatalog(relativePath: string): Record<string, unknown> {
  return JSON.parse(readFileSync(new URL(relativePath, import.meta.url), 'utf8')) as Record<
    string,
    unknown
  >
}

function createRealI18n(): LoftI18n {
  return createLoftI18n({
    englishResources: readCatalog('../../../renderer/src/i18n/en-runtime-required.json'),
    loadCatalog: async (language) =>
      readCatalog(`../../../renderer/src/i18n/locales/${language}.json`)
  })
}

function usageSource(provider: ManualAccessCase['provider'], error: string): UsageStatusCopySource {
  return {
    provider,
    error,
    usageMetadata: { failureKind: 'keychain-unavailable' }
  }
}

describe('manual-access usage status copy localization', () => {
  it.each(CASES)('renders exact English, zh, and zh-Hant copy for $provider', async (entry) => {
    const orca = createRealI18n()
    const source = usageSource(entry.provider, entry.en)

    expect(getKnownRateLimitErrorKey(entry.en)).toBe(entry.key)

    await orca.i18n.changeLanguage('en')
    expect(getProviderUsageStatusLabel(source, orca.translate)).toBe(LABEL_BY_LOCALE.en)
    expect(getProviderUsageErrorMessage(source, orca.translate)).toBe(entry.en)
    expect(formatRateLimitUserFacingError(entry.en, orca.translate)).toBe(entry.en)

    await orca.i18n.changeLanguage('zh')
    expect(getProviderUsageStatusLabel(source, orca.translate)).toBe(LABEL_BY_LOCALE.zh)
    expect(getProviderUsageErrorMessage(source, orca.translate)).toBe(entry.zh)
    expect(formatRateLimitUserFacingError(entry.en, orca.translate)).toBe(entry.zh)

    await orca.i18n.changeLanguage('zh-Hant')
    expect(getProviderUsageStatusLabel(source, orca.translate)).toBe(LABEL_BY_LOCALE['zh-Hant'])
    expect(getProviderUsageErrorMessage(source, orca.translate)).toBe(entry.zhHant)
    expect(formatRateLimitUserFacingError(entry.en, orca.translate)).toBe(entry.zhHant)

    // Reactive switch back to English keeps the exact original wording.
    await orca.i18n.changeLanguage('en')
    expect(getProviderUsageStatusLabel(source, orca.translate)).toBe(LABEL_BY_LOCALE.en)
    expect(getProviderUsageErrorMessage(source, orca.translate)).toBe(entry.en)
  })

  it.each(['fr', 'ja'] as const)(
    'falls back cleanly to English for non-Chinese locale %s',
    async (locale) => {
      const orca = createRealI18n()
      await orca.i18n.changeLanguage(locale)

      for (const entry of CASES) {
        const source = usageSource(entry.provider, entry.en)
        expect(getProviderUsageStatusLabel(source, orca.translate)).toBe(LABEL_BY_LOCALE.en)
        expect(getProviderUsageErrorMessage(source, orca.translate)).toBe(entry.en)
        expect(formatRateLimitUserFacingError(entry.en, orca.translate)).toBe(entry.en)
      }
    }
  )

  it('localizes the label and falls back to raw text for unknown manual-access errors', async () => {
    const orca = createRealI18n()
    const unknown = 'Manual access required. Unlock the provider manually to continue.'
    const source = usageSource('cursor', unknown)

    await orca.i18n.changeLanguage('zh')
    expect(getProviderUsageStatusLabel(source, orca.translate)).toBe(LABEL_BY_LOCALE.zh)
    expect(getProviderUsageErrorMessage(source, orca.translate)).toBe(unknown)

    await orca.i18n.changeLanguage('zh-Hant')
    expect(getProviderUsageStatusLabel(source, orca.translate)).toBe(LABEL_BY_LOCALE['zh-Hant'])
    expect(getProviderUsageErrorMessage(source, orca.translate)).toBe(unknown)
  })

  it('keeps main-process English host strings and stale-policy prefix match intact', () => {
    for (const entry of CASES) {
      for (const file of entry.hostFiles) {
        const source = readFileSync(new URL(file, import.meta.url), 'utf8')
        expect(source, file).toContain(entry.en)
      }
    }
    const policy = readFileSync(
      new URL('../../../main/rate-limits/service/service-result-policy.ts', import.meta.url),
      'utf8'
    )
    expect(policy).toContain("fresh.error?.startsWith('Manual access required.')")
  })
})
