import type {
  CreateCloudLinkedLoftProfileArgs,
  LoftProfileListState
} from '../../../shared/loft-profiles/loft-profiles'
import type { ActiveLoftProfileState } from '../profile-index-store'
import { createCloudLinkedLoftProfileRecord, linkLoftProfileToCloud } from './profile-cloud-index'
import { readCloudSession, signInCloudSession } from '../cloud-session/profile-cloud-session-owner'
import { createDevLoftCloudSession } from './profile-cloud-dev-auth'

type DevCreateProfileResult =
  | {
      status: 'created'
      list: ReturnType<typeof createCloudLinkedLoftProfileRecord>
    }
  | { status: 'reconnect-required' }

type DevMutationResult =
  | {
      status: 'updated'
      list: LoftProfileListState
    }
  | { status: 'reconnect-required' }

export function connectDevLoftCloudProfile(
  active: ActiveLoftProfileState,
  userDataPath: string
): LoftProfileListState {
  const session = createDevLoftCloudSession({ localProfileId: active.profile.id })
  signInCloudSession(active.profile.id, userDataPath, session)
  return linkLoftProfileToCloud(
    active.profile.id,
    session.cloud,
    userDataPath,
    session.capabilities
  )
}

export function createDevCloudLinkedLoftProfile(
  active: ActiveLoftProfileState,
  userDataPath: string,
  args: CreateCloudLinkedLoftProfileArgs
): DevCreateProfileResult {
  if (readCloudSession(active.profile.id, userDataPath).status !== 'found') {
    return { status: 'reconnect-required' }
  }
  const session = createDevLoftCloudSession({ orgId: args.orgId })
  const list = createCloudLinkedLoftProfileRecord(
    session.cloud,
    { name: args.name, capabilities: session.capabilities },
    userDataPath
  )
  signInCloudSession(list.profile.id, userDataPath, session)
  return { status: 'created', list }
}

export function refreshDevLoftCloudProfile(
  active: ActiveLoftProfileState,
  userDataPath: string
): DevMutationResult {
  if (
    !active.profile.cloud ||
    readCloudSession(active.profile.id, userDataPath).status !== 'found'
  ) {
    return { status: 'reconnect-required' }
  }
  const session = createDevLoftCloudSession({
    localProfileId: active.profile.id,
    cloudProfileId: active.profile.cloud.cloudProfileId,
    orgId: active.profile.cloud.activeOrgId
  })
  signInCloudSession(active.profile.id, userDataPath, session)
  return {
    status: 'updated',
    list: linkLoftProfileToCloud(
      active.profile.id,
      session.cloud,
      userDataPath,
      session.capabilities
    )
  }
}

export function selectDevLoftCloudOrg(
  active: ActiveLoftProfileState,
  userDataPath: string,
  orgId: string
): DevMutationResult {
  if (
    !active.profile.cloud ||
    readCloudSession(active.profile.id, userDataPath).status !== 'found'
  ) {
    return { status: 'reconnect-required' }
  }
  const session = createDevLoftCloudSession({
    localProfileId: active.profile.id,
    cloudProfileId: active.profile.cloud.cloudProfileId,
    orgId
  })
  signInCloudSession(active.profile.id, userDataPath, session)
  return {
    status: 'updated',
    list: linkLoftProfileToCloud(
      active.profile.id,
      session.cloud,
      userDataPath,
      session.capabilities
    )
  }
}
