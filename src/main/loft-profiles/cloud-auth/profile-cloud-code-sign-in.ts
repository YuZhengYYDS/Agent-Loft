import { LOFT_LOCAL_ONLY } from '../../../shared/loft-local-only'
import type { ConnectCurrentLoftProfileResult } from '../../../shared/loft-profiles/loft-profiles'
import type { LoftCloudAuthConfig } from './profile-cloud-auth-config'
import { exchangeLoftCloudAuthCode } from './profile-cloud-client'
import { beginCloudConnectAttempt } from './profile-cloud-connect-attempts'
import type { LoftCloudAuthorizationCode } from './profile-cloud-pkce'
import { getCurrentLoftProfileAuthStatus } from './profile-cloud-service'
import {
  commitExchangedCloudSession,
  type CloudSessionCommitGuards
} from '../cloud-session/profile-cloud-session-commit'
import { ensureActiveLoftProfile } from '../profile-index-store'
import { loadOrCreateHostInstallationId } from '../../runtime/hosts/platform-probe/host-descriptor'

/** Redeems a code whose browser leg ran on another device; the verifier never left this host. */
export async function signInCurrentLoftProfileWithCode(
  userDataPath: string,
  config: LoftCloudAuthConfig,
  code: LoftCloudAuthorizationCode,
  guards: CloudSessionCommitGuards = {}
): Promise<ConnectCurrentLoftProfileResult> {
  if (LOFT_LOCAL_ONLY) {
    throw new Error('Cloud services are unavailable in Agent Loft.')
  }
  const active = ensureActiveLoftProfile(userDataPath)
  const attempt = beginCloudConnectAttempt()
  const auth = () => getCurrentLoftProfileAuthStatus(userDataPath)
  let exchange: Awaited<ReturnType<typeof exchangeLoftCloudAuthCode>>
  try {
    exchange = await exchangeLoftCloudAuthCode(config, {
      ...code,
      localProfileId: active.profile.id,
      // Created if missing: a first sign-in may come before anything else wrote it.
      machineId: await loadOrCreateHostInstallationId(userDataPath).catch(() => null)
    })
  } catch (error) {
    return {
      status: 'failed',
      auth: auth(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
  const outcome = await commitExchangedCloudSession({
    config,
    profileId: active.profile.id,
    userDataPath,
    attempt,
    exchange,
    guards
  })
  if (outcome.status === 'cancelled') {
    return { status: 'cancelled', auth: auth() }
  }
  if (outcome.status === 'refused') {
    // The refusal's English, and its code when it has one.
    return { ...outcome, status: 'failed', auth: auth() }
  }
  return {
    status: 'connected',
    auth: auth(),
    activeProfileId: outcome.list.activeProfileId,
    profiles: outcome.list.profiles
  }
}
