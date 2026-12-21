import type { StateCreator } from 'zustand'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { hostCopyCodeText } from '@/lib/host-copy/host-copy-text'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import type {
  ConnectCurrentLoftProfileResult,
  CreateCloudLinkedLoftProfileResult,
  RefreshCurrentLoftProfileAuthResult,
  SelectLoftProfileOrgResult,
  SignOutCurrentLoftProfileResult
} from '../../../../../shared/loft-profiles/loft-profiles'
import type { AppState } from '../../types'

export const SIGN_IN_FAILED_TOAST_ID = 'loft-sign-in-failed'

function showSignInFailedToast(description: string): void {
  toast.error(
    translate('auto.store.slices.loft.profiles.33290e88ed', 'Failed to connect profile'),
    {
      id: SIGN_IN_FAILED_TOAST_ID,
      // Why: it lands while the person is still in the browser, so it waits for them.
      duration: Infinity,
      description
    }
  )
}

export type LoftProfilesAuthActions = {
  createCloudLinkedLoftProfile: (args: {
    orgId?: string
    name?: string
  }) => Promise<CreateCloudLinkedLoftProfileResult | null>
  connectCurrentLoftProfile: () => Promise<ConnectCurrentLoftProfileResult | null>
  refreshCurrentLoftProfileAuth: () => Promise<RefreshCurrentLoftProfileAuthResult | null>
  signOutCurrentLoftProfile: (options?: {
    suppressSuccessToast?: boolean
  }) => Promise<SignOutCurrentLoftProfileResult | null>
  selectLoftProfileOrg: (orgId: string) => Promise<SelectLoftProfileOrgResult | null>
}

export const createLoftProfilesAuthActions: StateCreator<
  AppState,
  [],
  [],
  LoftProfilesAuthActions
> = (set, get) => {
  let nextConnectAttempt = 0
  let appliedConnectAttempt = 0

  return {
    createCloudLinkedLoftProfile: async (args) => {
      try {
        const result = await window.api.loftProfiles.createCloudLinked(args)
        set({
          loftProfileAuthStatus: result.auth,
          ...(result.status === 'created'
            ? {
                activeLoftProfileId: result.activeProfileId,
                loftProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'created') {
          toast.success(
            translate('auto.store.slices.loft.profiles.319d7cf39b', 'Cloud profile created')
          )
        } else if (result.status === 'reconnect-required') {
          toast.error(
            translate('auto.store.slices.loft.profiles.d6e764e7db', 'Reconnect this profile')
          )
        } else if (result.status === 'failed') {
          toast.error(
            translate(
              'auto.store.slices.loft.profiles.f0c9e11a6d',
              'Failed to create cloud profile'
            ),
            { description: result.error }
          )
        }
        return result
      } catch (err) {
        console.error('Failed to create Agent Loft cloud profile:', err)
        toast.error(
          translate('auto.store.slices.loft.profiles.f0c9e11a6d', 'Failed to create cloud profile'),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    },

    connectCurrentLoftProfile: async () => {
      const attempt = ++nextConnectAttempt
      try {
        // Pending PKCE must not block retry; newer linked waits supersede older callbacks.
        const result = await window.api.loftProfiles.connectCurrent()
        if (attempt < appliedConnectAttempt) {
          return result
        }
        // Why: a new failure updates the toast in place; dismissing first can swallow it mid-exit.
        // A superseded attempt's late result must not clear a newer attempt's failure.
        if (attempt === nextConnectAttempt && result.status !== 'failed') {
          toast.dismiss(SIGN_IN_FAILED_TOAST_ID)
        }
        const alreadyConnected = get().loftProfileAuthStatus?.state === 'connected'
        set({
          loftProfileAuthStatus: result.auth,
          ...(result.status === 'connected'
            ? {
                activeLoftProfileId: result.activeProfileId,
                loftProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'connected') {
          appliedConnectAttempt = attempt
          if (!alreadyConnected) {
            toast.success(
              translate('auto.store.slices.loft.profiles.9fcb07a796', 'Profile connected')
            )
          }
        } else if (result.status === 'unconfigured') {
          toast.error(
            translate(
              'auto.store.slices.loft.profiles.8b8fa73174',
              'Cloud account features are disabled in local Agent Loft.'
            ),
            {
              description: result.auth.setupMessage
            }
          )
        } else if (result.status === 'timed-out' && !alreadyConnected) {
          toast.error(
            translate('auto.store.slices.loft.profiles.signInTimedOut', 'Sign-in timed out')
          )
        } else if (
          result.status === 'failed' &&
          !alreadyConnected &&
          result.auth.state !== 'connected'
        ) {
          showSignInFailedToast(
            hostCopyCodeText(result.errorCode, translate, result.errorParams) ?? result.error
          )
        }
        return result
      } catch (err) {
        console.error('Failed to connect Agent Loft profile:', err)
        if (
          attempt >= appliedConnectAttempt &&
          get().loftProfileAuthStatus?.state !== 'connected'
        ) {
          showSignInFailedToast(readIpcErrorDetail(err) ?? String(err))
        }
        return null
      }
    },

    refreshCurrentLoftProfileAuth: async () => {
      try {
        const result = await window.api.loftProfiles.refreshAuth()
        set({
          loftProfileAuthStatus: result.auth,
          ...(result.status === 'refreshed'
            ? {
                activeLoftProfileId: result.activeProfileId,
                loftProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'reconnect-required') {
          toast.error(
            translate('auto.store.slices.loft.profiles.d6e764e7db', 'Reconnect this profile')
          )
        } else if (result.status === 'failed') {
          toast.error(
            translate(
              'auto.store.slices.loft.profiles.2f6c78a039',
              'Failed to refresh profile auth'
            ),
            { description: result.error }
          )
        }
        return result
      } catch (err) {
        console.error('Failed to refresh Agent Loft profile auth:', err)
        toast.error(
          translate('auto.store.slices.loft.profiles.2f6c78a039', 'Failed to refresh profile auth'),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    },

    signOutCurrentLoftProfile: async (options) => {
      nextConnectAttempt += 1
      appliedConnectAttempt = nextConnectAttempt
      toast.dismiss(SIGN_IN_FAILED_TOAST_ID)
      try {
        const result = await window.api.loftProfiles.signOutCurrent()
        set({
          activeLoftProfileId: result.activeProfileId,
          loftProfiles: result.profiles,
          loftProfileAuthStatus: result.auth
        })
        if (!options?.suppressSuccessToast && result.auth.state !== 'connected') {
          toast.success(
            translate(
              'auto.store.slices.loft.profiles.a37b5e6d37',
              'Cloud account features are disabled in local Agent Loft.'
            )
          )
        }
        return result
      } catch (err) {
        console.error('Failed to sign out of Agent Loft profile:', err)
        toast.error(translate('auto.store.slices.loft.profiles.83600521e7', 'Failed to sign out'), {
          description: readIpcErrorDetail(err) ?? String(err)
        })
        return null
      }
    },

    selectLoftProfileOrg: async (orgId) => {
      try {
        const result = await window.api.loftProfiles.selectOrg({ orgId })
        set({
          loftProfileAuthStatus: result.auth,
          ...(result.status === 'selected'
            ? {
                activeLoftProfileId: result.activeProfileId,
                loftProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'reconnect-required') {
          toast.error(
            translate('auto.store.slices.loft.profiles.d6e764e7db', 'Reconnect this profile')
          )
        } else if (result.status === 'failed') {
          toast.error(
            translate(
              'auto.store.slices.loft.profiles.76deec8f58',
              'Failed to switch organization'
            ),
            { description: result.error }
          )
        }
        return result
      } catch (err) {
        console.error('Failed to switch Agent Loft profile org:', err)
        toast.error(
          translate('auto.store.slices.loft.profiles.76deec8f58', 'Failed to switch organization'),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    }
  }
}
