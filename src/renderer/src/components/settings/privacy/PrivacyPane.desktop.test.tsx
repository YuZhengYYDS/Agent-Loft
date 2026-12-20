// @vitest-environment happy-dom
import { createLoftI18n } from '../../../../../shared/i18n/loft-i18n-instance'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DiagnosticsStatusPayload } from '../../../../../preload/api/diagnostics/telemetry-api'
import type { TelemetryConsentState } from '../../../../../shared/telemetry/telemetry-consent-types'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { PrivacyPane } from './PrivacyPane'

// Load main-process decisions in Vitest without pulling Electron globals into the web project.
const { resolveObservabilityConsent } = await vi.importActual<{
  resolveObservabilityConsent: () => Pick<
    DiagnosticsStatusPayload,
    'localFileEnabled' | 'bundleEnabled' | 'disabledReason'
  >
}>('../../../../../main/observability')
const { resolveTelemetryDisableEnv } = await vi.importActual<{
  resolveTelemetryDisableEnv: () => TelemetryConsentState | null
}>('../../../../../main/telemetry/consent')

vi.mock('@/store/actions', () => ({ appStoreActions: { fetchSettings: vi.fn() } }))
vi.mock('@/lib/browser/navigation/app-http-link-open', () => ({ openAppHttpLink: vi.fn() }))
vi.mock('../../../diagnostics/telemetry/telemetry', () => ({
  PRIVACY_URL: '',
  getConsentState: async () => resolveTelemetryDisableEnv() ?? { effective: 'enabled' },
  setOptIn: vi.fn()
}))

beforeEach(() => {
  for (const key of [
    'CI',
    'GITHUB_ACTIONS',
    'GITLAB_CI',
    'CIRCLECI',
    'TRAVIS',
    'BUILDKITE',
    'JENKINS_URL',
    'TEAMCITY_VERSION',
    'DO_NOT_TRACK',
    'ORCA_TELEMETRY_DISABLED',
    'AGENT_LOFT_TELEMETRY_DISABLED',
    'ORCA_DIAGNOSTICS_DISABLED'
  ]) {
    vi.stubEnv(key, undefined)
  }
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const settings = { telemetry: { optedIn: true } } as GlobalSettings

function mountPane() {
  const status = resolveObservabilityConsent()
  vi.stubGlobal('api', { diagnostics: { getStatus: async () => status } })
  const view = render(<PrivacyPane settings={settings} />)
  expect(view.container.textContent).not.toMatch(/inspect|share yourself|sends anonymous/i)
  const create = view.getByRole('button', { name: 'Create diagnostic file' })
  expect(create.hasAttribute('disabled')).toBe(true)
  return { ...view, create, status }
}

it.each([undefined, '0', '1'])('applies desktop startup with external flags %s', async (value) => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('DO_NOT_TRACK', value === '1' ? '1' : undefined)
  // Execute only the actual desktop assignment, without importing Electron or starting services.
  const source = readFileSync('src/main/index.ts', 'utf8')
  const assignment = source.match(
    /^process\.env\.AGENT_LOFT_TELEMETRY_DISABLED = process\.env\.ORCA_TELEMETRY_DISABLED = '1'$/m
  )
  const env = { AGENT_LOFT_TELEMETRY_DISABLED: value, ORCA_TELEMETRY_DISABLED: value }
  runInNewContext(assignment![0], { process: { env } })
  for (const [name, flag] of Object.entries(env)) {
    expect(flag).toBe('1')
    vi.stubEnv(name, flag)
  }
  const { status, container, create, findByText, getByRole } = mountPane()
  expect(status).toEqual({
    localFileEnabled: true,
    bundleEnabled: false,
    disabledReason: value === '1' ? 'do_not_track' : 'orca_telemetry_disabled'
  })
  await findByText(/Telemetry is disabled in this version/)
  expect(container.textContent).toContain('Local logging remains enabled')
  expect(container.textContent?.includes('DO_NOT_TRACK')).toBe(value === '1')
  expect(container.textContent).not.toMatch(
    /unset|restart|inspect|share yourself|send to support|delete sent|ORCA_/i
  )
  expect(create.hasAttribute('disabled')).toBe(true)
  expect(getByRole('switch').getAttribute('aria-checked')).toBe('false')
  expect(getByRole('switch').hasAttribute('disabled')).toBe(true)
})

it('keeps local creation available when development consent allows it', async () => {
  vi.stubEnv('DEV', true)
  const { create, container } = mountPane()
  await waitFor(() => expect(create.hasAttribute('disabled')).toBe(false))
  expect(container.textContent).toContain('inspect or share yourself')
})

it.each(['ci', 'diagnostics'])(
  'does not promise local logs when disabled by %s',
  async (reason) => {
    vi.stubEnv('CI', reason === 'ci' ? 'true' : undefined)
    vi.stubEnv('ORCA_DIAGNOSTICS_DISABLED', '1')
    const { status, container, findByText } = mountPane()
    expect(status.localFileEnabled).toBe(false)
    await findByText(reason === 'ci' ? /Running in CI/ : /disabled by the environment/)
    expect(container.textContent).not.toContain('Local logging remains enabled')
  }
)

it('ships localized status and search copy and falls back to runtime English', async () => {
  const catalog = (path: string) =>
    JSON.parse(readFileSync(`src/renderer/src/i18n/${path}.json`, 'utf8'))
  const englishResources = catalog('en-runtime-required')
  const { i18n, translate } = createLoftI18n({ englishResources, loadCatalog: () => undefined })
  const prefix = 'auto.components.settings.'
  const keys = [
    'PrivacyPane.36e0e2e63b',
    'PrivacyPane.79a0f3c16c',
    'PrivacyPane.8bfdd23a88',
    'PrivacyPane.e3970bbbf5',
    'PrivacyPane.fe904ac984',
    'PrivacyDiagnosticsRows.5a7cbe069a',
    'PrivacyDiagnosticsRows.63d03261d1',
    'PrivacyDiagnosticsRows.d37e92a06b',
    'PrivacyDiagnosticsSection.af2fc82cde',
    'privacy.search.6776226be7',
    'privacy.search.6d258d2ed6',
    'privacy.search.8b08f32366',
    'privacy.search.aa3b794c17',
    'privacy.search.b707cc3981'
  ]
  // The generator omits English entries identical to their inline fallback.
  const defaults = new Map<string, string>()
  for (const file of ['PrivacyPane.tsx', 'PrivacyDiagnosticsSection.tsx', 'privacy-search.ts']) {
    const source = readFileSync(`src/renderer/src/components/settings/privacy/${file}`, 'utf8')
    for (const match of source.matchAll(/'(auto\.components\.settings\.[^']+)',\s*'([^']+)'/g)) {
      defaults.set(match[1], match[2])
    }
  }
  for (const locale of ['en', 'de', 'es', 'fr', 'ja', 'ko', 'pt', 'ru', 'tr', 'zh', 'zh-Hant']) {
    const resources = catalog(`locales/${locale}`)
    i18n.addResourceBundle('test', 'translation', resources)
    for (const key of keys) {
      const value = i18n.getResource('test', 'translation', prefix + key)
      expect(value).toEqual(expect.any(String))
      expect(value.trim()).not.toBe('')
      expect(value).not.toMatch(/ORCA_|unset|restart|重新启动|发送匿名/i)
      if (locale === 'en') {
        expect(defaults.get(prefix + key)).toBe(value)
        expect(translate(prefix + key, defaults.get(prefix + key)!)).toBe(value)
      }
    }
    i18n.removeResourceBundle('test', 'translation')
  }
  i18n.addResourceBundle('zh', 'translation', {})
  await i18n.changeLanguage('zh')
  const versionKey = `${prefix}PrivacyPane.36e0e2e63b`
  expect(translate(versionKey, defaults.get(versionKey)!)).toBe(
    'Telemetry is disabled in this version.'
  )
})
