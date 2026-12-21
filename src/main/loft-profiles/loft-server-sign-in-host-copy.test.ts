import { afterEach, describe, expect, it, vi } from 'vitest'
import { isLoftAccountApprovalPrompt } from '../../shared/loft-account-server-sign-in'
import { hostCopyEnglish } from '../../shared/host-copy/host-copy'

vi.mock('./loft-account-server-status', () => ({
  readLoftAccountStorage: () => ({ kind: 'os-keychain' }),
  toServerStatus: () => ({ state: 'signed-out' })
}))
vi.mock('./cloud-auth/profile-cloud-auth-config', () => ({
  getLoftCloudAuthConfig: () => ({
    configured: true,
    config: { authorizeEndpoint: 'https://cloud.example.test/authorize', scope: 'openid' }
  })
}))

import { LoftServerSignIn } from './loft-server-sign-in'

const OWNER = 'phone-1'
const POLICY_ERROR = 'Invalid allowedOrgIds value in managed policy.'
let signIn: LoftServerSignIn | null = null

afterEach(() => {
  signIn?.dispose()
  signIn = null
})

async function failedFlowFor(result: Record<string, unknown>) {
  const account = {
    getAuthStatus: vi.fn().mockReturnValue({ state: 'signed-out', activeProfileId: 'p1' }),
    signInWithCode: vi.fn().mockResolvedValue({ auth: {}, ...result }),
    selectOrg: vi.fn(),
    signOut: vi.fn(),
    refreshAuth: vi.fn()
  }
  signIn = new LoftServerSignIn({ account, probe: async () => true })
  const started = signIn.startSignIn(OWNER, 'sign-in')
  const waiting = await signIn.waitSignIn(OWNER, started.flowId, started.revision)
  const prompt = waiting.prompt
  if (!prompt || isLoftAccountApprovalPrompt(prompt)) {
    throw new Error('expected a paste prompt')
  }
  signIn.completeSignIn(OWNER, started.flowId, {
    code: 'code-1',
    state: prompt.state,
    redirectUri: 'https://cloud.example.test/code'
  })
  let flow = waiting
  while (flow.phase !== 'failed') {
    flow = await signIn.waitSignIn(OWNER, started.flowId, flow.revision)
  }
  return flow
}

describe('Agent Loft account sign-in refusals on the wire', () => {
  it('sends an organization-policy refusal with its code and params beside the same English', async () => {
    const error = hostCopyEnglish('orcaAccountOrgPolicyInvalid', { error: POLICY_ERROR })
    const flow = await failedFlowFor({
      status: 'failed',
      error,
      errorCode: 'orcaAccountOrgPolicyInvalid',
      errorParams: { error: POLICY_ERROR }
    })
    expect(flow).toMatchObject({
      error:
        'This device has an invalid organization policy (Invalid allowedOrgIds value in managed policy.). Contact your IT administrator.',
      errorCode: 'orcaAccountOrgPolicyInvalid',
      errorParams: { error: POLICY_ERROR }
    })
  })

  it('sends the approved-organization refusal with its code and no params', async () => {
    const flow = await failedFlowFor({
      status: 'failed',
      error: hostCopyEnglish('orcaAccountOrgNotApproved'),
      errorCode: 'orcaAccountOrgNotApproved'
    })
    expect(flow.error).toBe(
      'This device is managed by your organization. Sign in with an account belonging to an approved organization.'
    )
    expect(flow.errorCode).toBe('orcaAccountOrgNotApproved')
    expect(flow.errorParams).toBeUndefined()
  })

  it('keeps an uncoded exchange failure as English only', async () => {
    const flow = await failedFlowFor({ status: 'failed', error: 'loft_cloud_request_failed_400' })
    expect(flow.error).toBe(
      "Agent Loft Cloud didn't accept that code. It may have expired or already been used. Start again."
    )
    expect(flow.errorCode).toBeUndefined()
  })
})
