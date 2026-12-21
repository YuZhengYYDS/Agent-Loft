import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hostCopyEnglish } from '../../../shared/host-copy/host-copy'
import type * as AuthConfig from './profile-cloud-auth-config'

const { commit } = vi.hoisted(() => ({ commit: vi.fn() }))

vi.mock('../cloud-session/profile-cloud-session-commit', () => ({
  commitExchangedCloudSession: commit
}))
vi.mock('../profile-index-store', () => ({
  ensureActiveLoftProfile: () => ({ profile: { id: 'p1' } })
}))
vi.mock('./profile-cloud-auth-status', () => ({
  getLoftProfileAuthStatusFromProfile: () => ({ state: 'signed-out' })
}))
vi.mock('./profile-cloud-auth-config', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isLoftCloudDevAuthEnabled: () => false,
  getLoftCloudAuthConfig: () => ({ configured: true, config: {} })
}))
vi.mock('./profile-cloud-client', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  exchangeLoftCloudAuthCode: vi.fn(async () => ({}))
}))
vi.mock('./profile-cloud-pkce', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  beginLoftCloudPkceFlow: vi.fn(async () => ({ code: 'c', respond: vi.fn() }))
}))
vi.mock('../../runtime/hosts/platform-probe/host-descriptor', () => ({
  loadOrCreateHostInstallationId: async () => 'machine-1'
}))

import { signInCurrentLoftProfileWithCode } from './profile-cloud-code-sign-in'
import { connectCurrentLoftProfile } from './profile-cloud-service'

// The real config reader, loaded during collection: the module itself is mocked above.
const actual = await vi.importActual<typeof AuthConfig>('./profile-cloud-auth-config')

const POLICY_ERROR = 'Invalid ssoDomainHint value in managed policy.'
const refusal = {
  status: 'refused',
  error: hostCopyEnglish('orcaAccountOrgPolicyInvalid', { error: POLICY_ERROR }),
  errorCode: 'orcaAccountOrgPolicyInvalid',
  errorParams: { error: POLICY_ERROR }
}
const failed = {
  status: 'failed',
  error: refusal.error,
  errorCode: 'orcaAccountOrgPolicyInvalid',
  errorParams: { error: POLICY_ERROR }
}

describe('an organization-policy refusal keeps its code on the way out', () => {
  beforeEach(() => commit.mockReset())

  it('through a code sign-in', async () => {
    commit.mockResolvedValue(refusal)
    const configState = actual.getLoftCloudAuthConfig(
      { AGENT_LOFT_CLOUD_API_URL: 'http://127.0.0.1:9', AGENT_LOFT_CLOUD_CLIENT_ID: 'client' },
      false,
      false
    )
    if (!configState.configured) {
      throw new Error('expected a configured Agent Loft Cloud')
    }
    const result = await signInCurrentLoftProfileWithCode('/user-data', configState.config, {
      code: 'c',
      codeVerifier: 'v',
      nonce: 'n',
      redirectUri: 'https://cloud.example.test/code',
      state: 's'
    })
    expect(result).toMatchObject(failed)
  })

  it('through the desktop browser sign-in', async () => {
    commit.mockResolvedValue(refusal)
    await expect(connectCurrentLoftProfile('/user-data', async () => {})).resolves.toMatchObject(
      failed
    )
  })

  it('leaves an uncoded refusal without a code', async () => {
    commit.mockResolvedValue({ status: 'refused', error: 'This link belongs to another account.' })
    const result = await connectCurrentLoftProfile('/user-data', async () => {})
    expect(result).toMatchObject({
      status: 'failed',
      error: 'This link belongs to another account.'
    })
    expect(result).not.toHaveProperty('errorCode', expect.anything())
  })
})
