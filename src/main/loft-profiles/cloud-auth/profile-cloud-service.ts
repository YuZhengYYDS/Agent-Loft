import { LOFT_LOCAL_ONLY } from '../../../shared/loft-local-only'
import type {
  ConnectCurrentLoftProfileResult,
  CreateCloudLinkedLoftProfileArgs,
  CreateCloudLinkedLoftProfileResult,
  LoftProfileAuthStatus,
  SelectLoftProfileOrgResult,
  SignOutCurrentLoftProfileResult
} from '../../../shared/loft-profiles/loft-profiles'
import { ensureActiveLoftProfile } from '../profile-index-store'
import { getLoftCloudAuthConfig, isLoftCloudDevAuthEnabled } from './profile-cloud-auth-config'
import {
  invalidateCloudSessionChanges,
  readCloudSession,
  signInCloudSession,
  signOutCloudSession
} from '../cloud-session/profile-cloud-session-owner'
import {
  createLoftCloudProfile,
  exchangeLoftCloudAuthCode,
  revokeLoftCloudSession
} from './profile-cloud-client'
import { beginLoftCloudPkceFlow, type LoftCloudBrowserReturn } from './profile-cloud-pkce'
import { loftCloudCallbackOutcomeOf } from './profile-cloud-callback-page'
import {
  createCloudLinkedLoftProfileRecord,
  unlinkLoftProfileFromCloud
} from './profile-cloud-index'
import { runWithFreshLoftCloudSession } from '../cloud-session/profile-cloud-session-refresh'
import {
  connectDevLoftCloudProfile,
  createDevCloudLinkedLoftProfile,
  selectDevLoftCloudOrg
} from './profile-cloud-dev-service'
import { getLoftProfileAuthStatusFromProfile } from './profile-cloud-auth-status'
import { selectCloudOrg } from '../cloud-org/profile-cloud-org-selection'
import {
  endLoftCloudSignInProgress,
  setLoftCloudSignInLink,
  startLoftCloudSignInProgress
} from './profile-cloud-sign-in-progress'
import { clearRelayRegionPreferenceCache } from '../../runtime/mobile-cloud-relay/region-selection/relay-region-preference'

import './profile-cloud-capability-refresh'
import {
  commitExchangedCloudSession,
  type CloudSessionCommitGuards
} from '../cloud-session/profile-cloud-session-commit'
import * as connectAttempts from './profile-cloud-connect-attempts'
import { loadOrCreateHostInstallationId } from '../../runtime/hosts/platform-probe/host-descriptor'

function invalidateOutstandingCloudConnectAttempts(): number {
  const epoch = connectAttempts.supersedeCloudConnectAttempts()
  endLoftCloudSignInProgress()
  return epoch
}

export function getCurrentLoftProfileAuthStatus(userDataPath: string): LoftProfileAuthStatus {
  return getLoftProfileAuthStatusFromProfile(ensureActiveLoftProfile(userDataPath), userDataPath)
}

export async function connectCurrentLoftProfile(
  userDataPath: string,
  openBrowser: (url: string) => Promise<void>,
  mayCommit?: CloudSessionCommitGuards['mayCommit']
): Promise<ConnectCurrentLoftProfileResult> {
  const active = ensureActiveLoftProfile(userDataPath)
  if (isLoftCloudDevAuthEnabled()) {
    const list = connectDevLoftCloudProfile(active, userDataPath)
    return {
      status: 'connected',
      auth: getCurrentLoftProfileAuthStatus(userDataPath),
      activeProfileId: list.activeProfileId,
      profiles: list.profiles
    }
  }

  const configState = getLoftCloudAuthConfig()
  if (!configState.configured) {
    return {
      status: 'unconfigured',
      auth: getLoftProfileAuthStatusFromProfile(active, userDataPath)
    }
  }

  const attempt = connectAttempts.beginCloudConnectAttempt()
  const browserWait = new AbortController()
  startLoftCloudSignInProgress(attempt, () => browserWait.abort())
  let respondToBrowser: LoftCloudBrowserReturn['respond'] | undefined
  const finish = (result: ConnectCurrentLoftProfileResult): ConnectCurrentLoftProfileResult => {
    respondToBrowser?.(loftCloudCallbackOutcomeOf(result))
    return result
  }
  try {
    const code = await beginLoftCloudPkceFlow(configState.config, active.profile.id, {
      openBrowser,
      signal: browserWait.signal,
      onAuthorizeUrl: (link) => setLoftCloudSignInLink(attempt, link)
    })
    respondToBrowser = code.respond
    // The browser came back, so its link is spent.
    setLoftCloudSignInLink(attempt, null)
    if (connectAttempts.isCloudConnectAttemptSuperseded(attempt)) {
      return finish({ status: 'cancelled', auth: getCurrentLoftProfileAuthStatus(userDataPath) })
    }
    const exchange = await exchangeLoftCloudAuthCode(configState.config, {
      ...code,
      localProfileId: active.profile.id,
      // Created if missing: a first sign-in may come before anything else wrote it.
      machineId: await loadOrCreateHostInstallationId(userDataPath).catch(() => null)
    })
    const outcome = await commitExchangedCloudSession({
      config: configState.config,
      profileId: active.profile.id,
      userDataPath,
      attempt,
      exchange,
      guards: { mayCommit }
    })
    if (outcome.status === 'cancelled') {
      return finish({ status: 'cancelled', auth: getCurrentLoftProfileAuthStatus(userDataPath) })
    }
    if (outcome.status === 'refused') {
      // The refusal's English, and its code when it has one.
      return finish({
        ...outcome,
        status: 'failed',
        auth: getCurrentLoftProfileAuthStatus(userDataPath)
      })
    }
    return finish({
      status: 'connected',
      auth: getCurrentLoftProfileAuthStatus(userDataPath),
      activeProfileId: outcome.list.activeProfileId,
      profiles: outcome.list.profiles
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (
      message === 'orca_cloud_auth_timeout' &&
      connectAttempts.isNewestCloudConnectAttempt(attempt)
    ) {
      return finish({ status: 'timed-out', auth: getCurrentLoftProfileAuthStatus(userDataPath) })
    }
    if (
      message === 'orca_cloud_auth_timeout' ||
      message === 'orca_cloud_auth_denied' ||
      message === 'orca_cloud_auth_cancelled'
    ) {
      return finish({ status: 'cancelled', auth: getCurrentLoftProfileAuthStatus(userDataPath) })
    }
    return finish({
      status: 'failed',
      auth: getCurrentLoftProfileAuthStatus(userDataPath),
      error: message
    })
  } finally {
    endLoftCloudSignInProgress(attempt)
  }
}

export async function signOutCurrentLoftProfile(
  userDataPath: string
): Promise<SignOutCurrentLoftProfileResult> {
  if (LOFT_LOCAL_ONLY) {
    throw new Error('Cloud services are unavailable in Agent Loft.')
  }
  // Pending browser sign-ins must not relink after explicit sign-out.
  const signOutEpoch = invalidateOutstandingCloudConnectAttempts()
  const active = ensureActiveLoftProfile(userDataPath)
  const configState = getLoftCloudAuthConfig()
  const session = readCloudSession(active.profile.id, userDataPath)
  // Fence before network I/O so in-flight refreshes cannot save after sign-out.
  invalidateCloudSessionChanges(active.profile.id, userDataPath)
  if (!isLoftCloudDevAuthEnabled() && configState.configured && session.status === 'found') {
    await revokeLoftCloudSession(configState.config, session.session).catch(() => undefined)
  }
  if (connectAttempts.cloudConnectLinkEpoch() > signOutEpoch) {
    const current = ensureActiveLoftProfile(userDataPath)
    return {
      status: 'signed-out',
      auth: getCurrentLoftProfileAuthStatus(userDataPath),
      activeProfileId: current.index.activeProfileId,
      profiles: current.index.profiles
    }
  }
  signOutCloudSession(active.profile.id, userDataPath)
  const list = unlinkLoftProfileFromCloud(active.profile.id, userDataPath)
  try {
    clearRelayRegionPreferenceCache(userDataPath)
  } catch {
    // A leftover latency cache must not fail the sign-out itself.
  }
  return {
    status: 'signed-out',
    auth: getCurrentLoftProfileAuthStatus(userDataPath),
    activeProfileId: list.activeProfileId,
    profiles: list.profiles
  }
}

export async function createCloudLinkedLoftProfile(
  userDataPath: string,
  args: CreateCloudLinkedLoftProfileArgs
): Promise<CreateCloudLinkedLoftProfileResult> {
  const active = ensureActiveLoftProfile(userDataPath)
  const currentAuth = () => getCurrentLoftProfileAuthStatus(userDataPath)
  if (isLoftCloudDevAuthEnabled()) {
    const result = createDevCloudLinkedLoftProfile(active, userDataPath, args)
    if (result.status !== 'created') {
      return {
        status: 'reconnect-required',
        auth: getLoftProfileAuthStatusFromProfile(active, userDataPath)
      }
    }
    return {
      status: 'created',
      auth: currentAuth(),
      activeProfileId: result.list.activeProfileId,
      profiles: result.list.profiles,
      profile: result.list.profile
    }
  }

  const configState = getLoftCloudAuthConfig()
  if (!configState.configured) {
    return {
      status: 'unconfigured',
      auth: getLoftProfileAuthStatusFromProfile(active, userDataPath)
    }
  }
  try {
    const operation = await runWithFreshLoftCloudSession(
      configState.config,
      active,
      userDataPath,
      (session) => createLoftCloudProfile(configState.config, session, args)
    )
    if (operation.status !== 'ok') {
      return { status: 'reconnect-required', auth: currentAuth() }
    }
    const created = operation.value
    const list = createCloudLinkedLoftProfileRecord(
      created.cloud,
      { name: args.name, capabilities: created.capabilities },
      userDataPath
    )
    signInCloudSession(list.profile.id, userDataPath, created)
    return {
      status: 'created',
      auth: currentAuth(),
      activeProfileId: list.activeProfileId,
      profiles: list.profiles,
      profile: list.profile
    }
  } catch (error) {
    return {
      status: 'failed',
      auth: currentAuth(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}

export async function selectCurrentLoftProfileOrg(
  userDataPath: string,
  orgId: string
): Promise<SelectLoftProfileOrgResult> {
  const active = ensureActiveLoftProfile(userDataPath)
  const currentAuth = () => getCurrentLoftProfileAuthStatus(userDataPath)
  if (isLoftCloudDevAuthEnabled()) {
    const result = selectDevLoftCloudOrg(active, userDataPath, orgId)
    if (result.status !== 'updated') {
      return {
        status: 'reconnect-required',
        auth: getLoftProfileAuthStatusFromProfile(active, userDataPath)
      }
    }
    return {
      status: 'selected',
      auth: currentAuth(),
      activeProfileId: result.list.activeProfileId,
      profiles: result.list.profiles
    }
  }

  const configState = getLoftCloudAuthConfig()
  if (!configState.configured) {
    return {
      status: 'unconfigured',
      auth: getLoftProfileAuthStatusFromProfile(active, userDataPath)
    }
  }
  try {
    const list = await selectCloudOrg({
      config: configState.config,
      active,
      userDataPath,
      orgId
    })
    if (!list) {
      return { status: 'reconnect-required', auth: currentAuth() }
    }
    return {
      status: 'selected',
      auth: currentAuth(),
      activeProfileId: list.activeProfileId,
      profiles: list.profiles
    }
  } catch (error) {
    return {
      status: 'failed',
      auth: currentAuth(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}
