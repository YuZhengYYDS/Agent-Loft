import './constants'
import { LOFT_BROWSER_PARTITION } from '../browser/browser-session-partition'
import type { ExecutionHostId } from '../execution-host/execution-host'
import type { HostCopyCode } from '../host-copy/host-copy'
import type { LoftCloudCapabilities } from './loft-cloud-capabilities'
import type { LoftManagedAuthGateState } from './loft-managed-policy'
import {
  BROWSER_SESSION_PARTITION_PREFIX,
  PROFILE_PARTITION_PREFIX
} from '../browser/loft-partition-names'

export const LOFT_PROFILE_INDEX_SCHEMA_VERSION = 1
export const DEFAULT_LOCAL_LOFT_PROFILE_ID = 'local-default'
export const DEFAULT_LOCAL_LOFT_PROFILE_NAME = 'Personal'
export {
  LOFT_PROFILE_AUTH_STATUS_CHANGED_CHANNEL,
  LOFT_PROFILE_SIGN_IN_PROGRESS_CHANGED_CHANNEL
} from './loft-profile-channels'

export type LoftProfileAvatar = {
  kind: 'initials'
  initials: string
  color: 'neutral'
}

export type LoftProfileKind = 'local' | 'cloud-linked'

export type LoftProfileCloudSummary = {
  cloudProfileId: string
  userId: string
  email: string
  displayName?: string
  activeOrgId?: string
  activeOrgName?: string
  linkedAt: number
  lastAgentCliLock?: {
    profileId: string
    userId: string
    cloudProfileId: string
    mode: 'not_governed' | 'member' | 'off' | 'remind' | 'auto' | 'unknown'
  }
  /** Persisted when a revoked/rejected session is cleared; cleared on sign-in or explicit sign-out. */
  unexpectedSignoutEventId?: string
}

export type LoftCloudOrgSummary = {
  orgId: string
  name: string
  role?: string
}

export type { LoftCloudCapabilities, LoftCloudCapabilityFlags } from './loft-cloud-capabilities'

export type LoftCloudSessionPersistence = 'none' | 'encrypted' | 'memory-only' | 'dev-plaintext'

export type LoftProfileAuthState = 'local' | 'unconfigured' | 'connected' | 'reconnect-required'

export type LoftProfileAuthStatus = {
  activeProfileId: string
  configured: boolean
  /** Configured Agent Loft Cloud sign-in origin (e.g. production or staging), when cloud auth is configured. */
  signInOrigin?: string
  state: LoftProfileAuthState
  persistence: LoftCloudSessionPersistence
  cloud?: LoftProfileCloudSummary
  organizations?: LoftCloudOrgSummary[]
  capabilities?: LoftCloudCapabilities
  managedGate?: LoftManagedAuthGateState
  credentialError?: string
  setupMessage?: string
}

export type LoftProfileSummary = {
  id: string
  name: string
  avatar: LoftProfileAvatar
  kind: LoftProfileKind
  createdAt: number
  updatedAt: number
  lastOpenedAt: number
  cloud?: LoftProfileCloudSummary
}

export type LoftProfileIndex = {
  schemaVersion: number
  activeProfileId: string
  profiles: LoftProfileSummary[]
}

export type LoftProfileListState = {
  activeProfileId: string
  profiles: LoftProfileSummary[]
}

export type LoftProfileListResult = LoftProfileListState & {
  // Gate the multi-profile switcher; default builds use one-profile account menus.
  multiProfileUi: boolean
}

export type CreateLocalLoftProfileArgs = {
  name?: string
}

export type CreateLocalLoftProfileResult = LoftProfileListState & {
  profile: LoftProfileSummary
}

export type CreateCloudLinkedLoftProfileArgs = {
  orgId?: string
  name?: string
}

export type SwitchLoftProfileArgs = {
  profileId: string
}

/** A committed switch or move always quits; relaunch-failed means the user must reopen Agent Loft. */
export type LoftProfileAppExit = 'relaunching' | 'relaunch-failed'

export type SwitchLoftProfileResult = {
  status: 'already-active' | LoftProfileAppExit
}

export type TransferLoftProfileProjectMode = 'move' | 'copy'

export type TransferLoftProfileProjectArgs = {
  sourceProfileId: string
  targetProfileId: string
  repoId: string
  mode: TransferLoftProfileProjectMode
}

export type FindLoftProfileProjectsByPathArgs = {
  path: string
  connectionId?: string | null
  executionHostId?: ExecutionHostId | null
  excludeProfileId?: string | null
}

export type LoftProfileProjectPresence = {
  profileId: string
  profileName: string
  profileKind: LoftProfileKind
  repoId: string
  repoName: string
}

export type FindLoftProfileProjectsByPathResult = {
  projects: LoftProfileProjectPresence[]
}

export type TransferLoftProfileProjectResult =
  | {
      status: 'transferred'
      mode: TransferLoftProfileProjectMode
      sourceProfileId: string
      targetProfileId: string
      sourceRepoId: string
      targetRepoId: string
      targetProjectId: string | null
      appExit?: LoftProfileAppExit
    }
  | {
      status: 'duplicate-target'
      sourceProfileId: string
      targetProfileId: string
      sourceRepoId: string
      duplicateRepoId: string
    }

/** A sign-in in flight; `link` is set only while the browser has not answered yet. */
export type LoftCloudSignInProgress = { link: string | null }

export type ConnectCurrentLoftProfileResult =
  | {
      status: 'connected'
      auth: LoftProfileAuthStatus
      activeProfileId: string
      profiles: LoftProfileSummary[]
    }
  | {
      status: 'unconfigured'
      auth: LoftProfileAuthStatus
    }
  | {
      status: 'cancelled'
      auth: LoftProfileAuthStatus
    }
  | {
      status: 'timed-out'
      auth: LoftProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: LoftProfileAuthStatus
      error: string
      /** A HOST_COPY code for `error`, so a client can show it in its own language. */
      errorCode?: HostCopyCode
      errorParams?: Record<string, string>
    }

export type CreateCloudLinkedLoftProfileResult =
  | {
      status: 'created'
      auth: LoftProfileAuthStatus
      activeProfileId: string
      profiles: LoftProfileSummary[]
      profile: LoftProfileSummary
    }
  | {
      status: 'unconfigured' | 'reconnect-required'
      auth: LoftProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: LoftProfileAuthStatus
      error: string
    }

export type SignOutCurrentLoftProfileResult = {
  status: 'signed-out'
  auth: LoftProfileAuthStatus
  activeProfileId: string
  profiles: LoftProfileSummary[]
}

export type SelectLoftProfileOrgArgs = {
  orgId: string
}

export type SelectLoftProfileOrgResult =
  | {
      status: 'selected'
      auth: LoftProfileAuthStatus
      activeProfileId: string
      profiles: LoftProfileSummary[]
    }
  | {
      status: 'unconfigured' | 'reconnect-required'
      auth: LoftProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: LoftProfileAuthStatus
      error: string
    }

export type RefreshCurrentLoftProfileAuthResult =
  | {
      status: 'refreshed'
      auth: LoftProfileAuthStatus
      activeProfileId: string
      profiles: LoftProfileSummary[]
    }
  | {
      status: 'local' | 'unconfigured' | 'reconnect-required'
      auth: LoftProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: LoftProfileAuthStatus
      error: string
    }

export function createDefaultLocalLoftProfile(now: number): LoftProfileSummary {
  return {
    id: DEFAULT_LOCAL_LOFT_PROFILE_ID,
    name: DEFAULT_LOCAL_LOFT_PROFILE_NAME,
    avatar: { kind: 'initials', initials: 'P', color: 'neutral' },
    kind: 'local',
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now
  }
}

function profilePartitionHash(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function getLoftProfileBrowserPartitionSegment(profileId: string): string {
  const safe = profileId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48) || 'profile'
  return `${safe}-${profilePartitionHash(profileId)}`
}

export function getLoftProfileBrowserDefaultPartition(profileId: string): string {
  if (profileId === DEFAULT_LOCAL_LOFT_PROFILE_ID) {
    return LOFT_BROWSER_PARTITION
  }
  return `${PROFILE_PARTITION_PREFIX}${getLoftProfileBrowserPartitionSegment(profileId)}-browser-default`
}

export function getLoftProfileBrowserSessionPartition(
  profileId: string,
  browserSessionProfileId: string
): string {
  if (profileId === DEFAULT_LOCAL_LOFT_PROFILE_ID) {
    return `${BROWSER_SESSION_PARTITION_PREFIX}${browserSessionProfileId}`
  }
  return `${PROFILE_PARTITION_PREFIX}${getLoftProfileBrowserPartitionSegment(
    profileId
  )}-browser-session-${browserSessionProfileId}`
}
