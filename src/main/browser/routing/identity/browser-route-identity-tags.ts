import {
  LEGACY_BROWSER_HOST_STORAGE_IDENTITY_TAG,
  LEGACY_LOCAL_SSH_BROWSER_IDENTITY_TAG
} from '../../../../shared/legacy/orca-persisted-names'

// First element of the JSON identity strings that name a route's storage and SSH authority.
export const BROWSER_HOST_STORAGE_IDENTITY_TAG = 'agent-loft-browser-execution-host-storage'
export const LOCAL_SSH_BROWSER_IDENTITY_TAG = 'agent-loft-local-ssh-browser'

/** New tag → the tag 1.7.x wrote, for re-deriving the exact name of a 1.7.x jar. */
export const LEGACY_IDENTITY_TAGS: ReadonlyMap<string, string> = new Map([
  [BROWSER_HOST_STORAGE_IDENTITY_TAG, LEGACY_BROWSER_HOST_STORAGE_IDENTITY_TAG],
  [LOCAL_SSH_BROWSER_IDENTITY_TAG, LEGACY_LOCAL_SSH_BROWSER_IDENTITY_TAG]
])
