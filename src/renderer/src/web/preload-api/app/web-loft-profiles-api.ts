import type { PreloadApi } from '../../../../../preload/api-types'
import {
  DEFAULT_LOCAL_LOFT_PROFILE_ID,
  createDefaultLocalLoftProfile
} from '../../../../../shared/loft-profiles/loft-profiles'
import { noopUnsubscribe } from '../web-storage'

export function createWebLoftProfilesApi(): Partial<PreloadApi> {
  const webLoftProfileAuthStatus = () =>
    Promise.resolve({
      activeProfileId: DEFAULT_LOCAL_LOFT_PROFILE_ID,
      configured: false,
      state: 'unconfigured' as const,
      persistence: 'none' as const,
      setupMessage: 'Cloud account sign-in is not available in the browser fallback.'
    })
  return {
    orcaProfiles: {
      list: () =>
        Promise.resolve({
          activeProfileId: DEFAULT_LOCAL_LOFT_PROFILE_ID,
          profiles: [createDefaultLocalLoftProfile(0)],
          multiProfileUi: false
        }),
      authStatus: webLoftProfileAuthStatus,
      onAuthStatusChanged: () => noopUnsubscribe,
      onSignInProgressChanged: () => noopUnsubscribe,
      createLocal: () =>
        Promise.resolve({
          activeProfileId: DEFAULT_LOCAL_LOFT_PROFILE_ID,
          profiles: [createDefaultLocalLoftProfile(0)],
          profile: createDefaultLocalLoftProfile(0)
        }),
      createCloudLinked: async () => ({
        status: 'unconfigured',
        auth: await webLoftProfileAuthStatus()
      }),
      switchProfile: () => Promise.resolve({ status: 'already-active' }),
      transferProject: (args) =>
        Promise.resolve({
          status: 'duplicate-target',
          sourceProfileId: args.sourceProfileId,
          targetProfileId: args.targetProfileId,
          sourceRepoId: args.repoId,
          duplicateRepoId: args.repoId
        }),
      findProjectProfiles: async () => ({ projects: [] }),
      connectCurrent: async () => ({
        status: 'unconfigured',
        auth: await webLoftProfileAuthStatus()
      }),
      signInProgress: async () => null,
      cancelSignIn: async () => {},
      refreshAuth: async () => ({
        status: 'unconfigured',
        auth: await webLoftProfileAuthStatus()
      }),
      signOutCurrent: async () => ({
        status: 'signed-out',
        auth: await webLoftProfileAuthStatus(),
        activeProfileId: DEFAULT_LOCAL_LOFT_PROFILE_ID,
        profiles: [createDefaultLocalLoftProfile(0)]
      }),
      selectOrg: async () => ({
        status: 'unconfigured',
        auth: await webLoftProfileAuthStatus()
      }),
      openCloudConsole: async () => ({ status: 'unconfigured' }),
      accountDeletionPreview: async () => ({ status: 'unconfigured' }),
      accountDeletionStart: async () => ({
        status: 'failed',
        error: '',
        errorCode: 'unconfigured'
      })
    }
  }
}
