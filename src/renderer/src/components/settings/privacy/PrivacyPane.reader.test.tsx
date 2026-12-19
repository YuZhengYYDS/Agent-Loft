// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { getConsentState } from '../../../diagnostics/telemetry/telemetry'
import { PrivacyPane } from './PrivacyPane'

vi.mock('@/store/actions', () => ({ appStoreActions: { fetchSettings: vi.fn() } }))
vi.mock('@/lib/browser/navigation/app-http-link-open', () => ({ openAppHttpLink: vi.fn() }))
vi.mock('./PrivacyDiagnosticsSection', () => ({ PrivacyDiagnosticsSection: () => null }))

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const version = 'Telemetry is disabled in this version.'
const settings = { telemetry: { optedIn: true } } as GlobalSettings

function mountWithSavedOptIn() {
  const view = render(<PrivacyPane settings={settings} />)
  const toggle = view.getByRole('switch')
  function expectOff() {
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(toggle.hasAttribute('disabled')).toBe(true)
    expect(view.container.textContent).not.toMatch(/anonymous|unset|restart/i)
  }
  expectOff()
  return { ...view, toggle, expectOff }
}

it.each(['throw', 'missing', 'invalid'])(
  'release desktop keeps telemetry off after %s',
  async (failure) => {
    vi.stubEnv('DEV', false)
    vi.stubGlobal(
      'api',
      failure === 'missing'
        ? undefined
        : {
            telemetryGetConsentState: async () => {
              if (failure === 'throw') {
                throw new Error('IPC unavailable')
              }
              return { effective: 'disabled', reason: 'invalid' }
            }
          }
    )
    expect(await getConsentState()).toEqual({ effective: 'pending_banner' })
    const { expectOff, container } = mountWithSavedOptIn()
    const initial = container.textContent
    await act(async () => {})
    expectOff()
    expect(container.textContent).toContain(version)
    expect(initial).toContain(version)
  }
)

it.each(['do_not_track', 'ci'])('release desktop preserves %s', async (reason) => {
  vi.stubEnv('DEV', false)
  vi.stubGlobal('api', {
    telemetryGetConsentState: async () => ({ effective: 'disabled', reason })
  })
  const { expectOff, findByText } = mountWithSavedOptIn()
  await findByText(reason === 'ci' ? /disabled in CI/ : /DO_NOT_TRACK/)
  expectOff()
})

it.each(['development', 'web'])('keeps pending consent interactive in %s', async (host) => {
  vi.stubEnv('DEV', host === 'development')
  vi.stubGlobal('__ORCA_WEB_CLIENT__', host === 'web')
  vi.stubGlobal('api', { telemetryGetConsentState: async () => ({ effective: 'pending_banner' }) })
  const { toggle, container, findByText } = mountWithSavedOptIn()
  await findByText(/Anonymous feature usage/)
  expect(toggle.hasAttribute('disabled')).toBe(false)
  expect(toggle.getAttribute('aria-checked')).toBe('true')
  expect(container.textContent).not.toContain(version)
})
