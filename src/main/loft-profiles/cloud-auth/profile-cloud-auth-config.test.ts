import { afterEach, describe, expect, it } from 'vitest'
import { installFakeAppEnvironment } from '../../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import { hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import {
  allowsPlaintextLoftCloudSession,
  getLoftCloudAuthConfig,
  getLoftPushGatewayUrl,
  isLoftCloudDevAuthEnabled
} from './profile-cloud-auth-config'

const DEV_OVERRIDES = {
  AGENT_LOFT_CLOUD_API_URL: 'http://127.0.0.1:8787',
  AGENT_LOFT_CLOUD_CLIENT_ID: 'local-client',
  LOFT_CLOUD_DEV_AUTH: '1',
  LOFT_CLOUD_ALLOW_PLAINTEXT_SESSION: '1'
}

describe('Agent Loft cloud auth config read from the installed app environment', () => {
  afterEach(() => installFakeAppEnvironment())

  it('refuses dev auth, plaintext sessions and HTTP endpoints in a packaged host', () => {
    installFakeAppEnvironment({ isPackaged: () => true })

    expect(isLoftCloudDevAuthEnabled(DEV_OVERRIDES)).toBe(false)
    expect(allowsPlaintextLoftCloudSession(DEV_OVERRIDES)).toBe(false)
    expect(getLoftCloudAuthConfig(DEV_OVERRIDES)).toEqual({
      configured: false,
      setupMessage: 'Agent Loft Cloud sign-in is not configured for this build.'
    })
    expect(getLoftPushGatewayUrl({ LOFT_PUSH_GATEWAY_URL: 'http://127.0.0.1:9000' })).toBe(
      'https://push.onorca.dev'
    )
    expect(getLoftCloudAuthConfig({})).toMatchObject({
      configured: true,
      config: { apiBaseUrl: 'https://login.onorca.dev', clientId: 'loft-desktop' }
    })
  })

  it('allows the dev overrides in an unpackaged host', () => {
    installFakeAppEnvironment({ isPackaged: () => false })

    expect(isLoftCloudDevAuthEnabled(DEV_OVERRIDES)).toBe(true)
    expect(allowsPlaintextLoftCloudSession(DEV_OVERRIDES)).toBe(true)
    expect(getLoftCloudAuthConfig(DEV_OVERRIDES)).toMatchObject({
      configured: true,
      config: { apiBaseUrl: 'http://127.0.0.1:8787', clientId: 'local-client' }
    })
    expect(getLoftCloudAuthConfig({})).toMatchObject({ configured: false })
  })

  it('ignores ORCA_CLOUD_* env overrides in a packaged managed host', () => {
    installFakeAppEnvironment({ isPackaged: () => true })

    expect(
      getLoftCloudAuthConfig(
        {
          AGENT_LOFT_CLOUD_API_URL: 'https://spoofed.example.com',
          AGENT_LOFT_CLOUD_CLIENT_ID: 'spoofed-client'
        },
        true,
        true
      )
    ).toMatchObject({
      configured: true,
      config: {
        apiBaseUrl: 'https://login.onorca.dev',
        authorizeEndpoint: 'https://login.onorca.dev/v1/desktop/auth/authorize',
        clientId: 'loft-desktop'
      }
    })
  })

  it('reads as unpackaged when no app environment is installed, as a bare Node import did', () => {
    // Test setup installs a fake environment, and there is no uninstall API.
    Reflect.deleteProperty(globalThis, Symbol.for('orca.host.appEnvironment'))
    expect(hasAppEnvironment()).toBe(false)

    expect(isLoftCloudDevAuthEnabled(DEV_OVERRIDES)).toBe(true)
    expect(getLoftCloudAuthConfig({})).toMatchObject({ configured: false })
  })
})
