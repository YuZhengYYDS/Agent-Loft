import type { StateCreator } from 'zustand'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import type {
  LoftCloudSignInProgress,
  LoftProfileAuthStatus,
  LoftProfileSummary,
  SwitchLoftProfileResult,
  TransferLoftProfileProjectArgs,
  TransferLoftProfileProjectResult
} from '../../../../../shared/loft-profiles/loft-profiles'
import type { AppState } from '../../types'
import {
  createLoftProfilesAuthActions,
  type LoftProfilesAuthActions
} from './loft-profiles-auth-actions'

export type LoftProfilesSlice = LoftProfilesAuthActions & {
  orcaProfiles: LoftProfileSummary[]
  activeOrcaProfileId: string | null
  orcaProfileAuthStatus: LoftProfileAuthStatus | null
  orcaProfileAuthStatusError: string | null
  orcaProfileAuthStatusLoading: boolean
  orcaProfileSignInProgress: LoftCloudSignInProgress | null
  loftProfilesMultiProfileUi: boolean
  loftProfilesLoading: boolean
  loftProfileSwitching: boolean
  fetchLoftProfiles: () => Promise<void>
  fetchLoftProfileAuthStatus: (
    reason?: 'initial' | 'retry' | 'refresh'
  ) => Promise<LoftProfileAuthStatus | null>
  createLocalLoftProfile: (name?: string) => Promise<LoftProfileSummary | null>
  switchLoftProfile: (profileId: string) => Promise<SwitchLoftProfileResult | null>
  transferLoftProfileProject: (
    args: TransferLoftProfileProjectArgs
  ) => Promise<TransferLoftProfileProjectResult | null>
}

function formatAuthStatusError(err: unknown): string {
  return (
    readIpcErrorDetail(err) ??
    translate(
      'auto.store.slices.orca.profiles.authStatusFailed',
      'Could not verify your organization sign-in status.'
    )
  )
}

const createAuthStatusReader: StateCreator<
  AppState,
  [],
  [],
  LoftProfilesSlice['fetchLoftProfileAuthStatus']
> = (set, get) => {
  let pending: Promise<LoftProfileAuthStatus | null> | null = null

  return (reason = 'refresh') => {
    const { orcaProfileAuthStatus, orcaProfileAuthStatusError } = get()
    if (reason === 'initial' && (orcaProfileAuthStatus || orcaProfileAuthStatusError)) {
      return Promise.resolve(orcaProfileAuthStatus)
    }
    // Gate mounts and retries share a read. An auth-change notification needs a fresh snapshot.
    if (pending && reason !== 'refresh') {
      return pending
    }
    const request = Promise.resolve()
      .then(() => window.api.orcaProfiles.authStatus())
      .then((status) => {
        if (pending === request) {
          set({ orcaProfileAuthStatus: status, orcaProfileAuthStatusError: null })
        }
        return status
      })
      .catch((err: unknown) => {
        if (pending === request) {
          console.error('Failed to fetch Agent Loft profile auth status:', err)
          set({ orcaProfileAuthStatusError: formatAuthStatusError(err) })
        }
        return null
      })
      .finally(() => {
        if (pending === request) {
          pending = null
          set({ orcaProfileAuthStatusLoading: false })
        }
      })
    pending = request
    set({ orcaProfileAuthStatusLoading: true })
    return request
  }
}

export const createLoftProfilesSlice: StateCreator<AppState, [], [], LoftProfilesSlice> = (
  set,
  get,
  api
) => ({
  orcaProfiles: [],
  activeOrcaProfileId: null,
  orcaProfileAuthStatus: null,
  orcaProfileAuthStatusError: null,
  orcaProfileAuthStatusLoading: false,
  orcaProfileSignInProgress: null,
  loftProfilesMultiProfileUi: false,
  loftProfilesLoading: false,
  loftProfileSwitching: false,

  fetchLoftProfiles: async () => {
    set({ loftProfilesLoading: true })
    try {
      const [state] = await Promise.all([
        window.api.orcaProfiles.list(),
        get().fetchLoftProfileAuthStatus('initial')
      ])
      set({
        activeOrcaProfileId: state.activeProfileId,
        orcaProfiles: state.profiles,
        loftProfilesMultiProfileUi: state.multiProfileUi
      })
    } catch (err) {
      console.error('Failed to fetch Agent Loft profiles:', err)
    } finally {
      set({ loftProfilesLoading: false })
    }
  },

  fetchLoftProfileAuthStatus: createAuthStatusReader(set, get, api),

  createLocalLoftProfile: async (name) => {
    try {
      const state = await window.api.orcaProfiles.createLocal({ name })
      set({
        activeOrcaProfileId: state.activeProfileId,
        orcaProfiles: state.profiles
      })
      void get().fetchLoftProfileAuthStatus()
      return state.profile
    } catch (err) {
      console.error('Failed to create Agent Loft profile:', err)
      toast.error(
        translate('auto.store.slices.orca.profiles.612f7f6861', 'Failed to create profile'),
        {
          description: readIpcErrorDetail(err) ?? String(err)
        }
      )
      return null
    }
  },

  ...createLoftProfilesAuthActions(set, get, api),

  switchLoftProfile: async (profileId) => {
    if (!profileId || profileId === get().activeOrcaProfileId) {
      return { status: 'already-active' }
    }
    set({ loftProfileSwitching: true })
    try {
      const result = await window.api.orcaProfiles.switchProfile({ profileId })
      if (result?.status !== 'relaunching' && result?.status !== 'relaunch-failed') {
        // Only a committed switch locks the switcher; stale already-active answers must unlock it.
        set({ loftProfileSwitching: false })
      }
      return result
    } catch (err) {
      console.error('Failed to switch Agent Loft profile:', err)
      set({ loftProfileSwitching: false })
      toast.error(
        translate('auto.store.slices.orca.profiles.7d4bc516ee', 'Failed to switch profile'),
        {
          description: readIpcErrorDetail(err) ?? String(err)
        }
      )
      return null
    }
  },

  transferLoftProfileProject: async (args) => {
    try {
      const result = await window.api.orcaProfiles.transferProject(args)
      if (result.status === 'duplicate-target') {
        toast.error(
          translate(
            'auto.store.slices.orca.profiles.f518e89aa5',
            'Project already exists in that profile'
          )
        )
      }
      if (result.status === 'transferred' && result.appExit) {
        set({ loftProfileSwitching: true })
      }
      return result
    } catch (err) {
      console.error('Failed to transfer Agent Loft profile project:', err)
      toast.error(
        translate('auto.store.slices.orca.profiles.f03ae7f27b', 'Failed to transfer project'),
        {
          description: readIpcErrorDetail(err) ?? String(err)
        }
      )
      return null
    }
  }
})
