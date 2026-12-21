import { ipcRenderer } from 'electron'
import { subscribeToIpc } from '../subscribe-to-ipc'
import type { PreloadApi } from '../../api-types'
import {
  LOFT_PROFILE_AUTH_STATUS_CHANGED_CHANNEL,
  LOFT_PROFILE_SIGN_IN_PROGRESS_CHANGED_CHANNEL
} from '../../../shared/loft-profiles/loft-profile-channels'
import type {
  LoftCloudSignInProgress,
  LoftProfileListResult,
  SwitchLoftProfileResult,
  TransferLoftProfileProjectResult
} from '../../../shared/loft-profiles/loft-profiles'
import { prepareAndInvokeAppRestart } from '../../renderer/restart/renderer-restart-wiring'
import { awaitBeforeUnloadCheckpoint } from '../../renderer/renderer-runtime'

export const loftProfilesApi = {
  initialManagedDevice: process.argv.includes('--orca-managed-device'),
  list: () => ipcRenderer.invoke('loftProfiles:list'),
  authStatus: () => ipcRenderer.invoke('loftProfiles:authStatus'),
  onAuthStatusChanged: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    return subscribeToIpc(LOFT_PROFILE_AUTH_STATUS_CHANGED_CHANNEL, listener)
  },
  onSignInProgressChanged: (
    callback: (progress: LoftCloudSignInProgress | null) => void
  ): (() => void) => {
    const listener = (_event: unknown, progress: LoftCloudSignInProgress | null): void =>
      callback(progress)
    return subscribeToIpc(LOFT_PROFILE_SIGN_IN_PROGRESS_CHANGED_CHANNEL, listener)
  },
  createLocal: (args) => ipcRenderer.invoke('loftProfiles:createLocal', args),
  createCloudLinked: (args) => ipcRenderer.invoke('loftProfiles:createCloudLinked', args),
  switchProfile: (args) =>
    prepareAndInvokeAppRestart(
      window,
      (): Promise<SwitchLoftProfileResult> => ipcRenderer.invoke('loftProfiles:switch', args),
      awaitBeforeUnloadCheckpoint,
      (result) => result.status !== 'already-active'
    ),
  transferProject: async (args) => {
    const invoke = (): Promise<TransferLoftProfileProjectResult> =>
      ipcRenderer.invoke('loftProfiles:transferProject', args)
    if (args.mode !== 'move') {
      return invoke()
    }
    const current: LoftProfileListResult = await ipcRenderer.invoke('loftProfiles:list')
    if (args.sourceProfileId !== current.activeProfileId) {
      return invoke()
    }
    return prepareAndInvokeAppRestart(
      window,
      invoke,
      awaitBeforeUnloadCheckpoint,
      (result) => result.status === 'transferred' && result.appExit !== undefined
    )
  },
  findProjectProfiles: (args) => ipcRenderer.invoke('loftProfiles:findProjectProfiles', args),
  connectCurrent: () => ipcRenderer.invoke('loftProfiles:connectCurrent'),
  signInProgress: () => ipcRenderer.invoke('loftProfiles:signInProgress'),
  cancelSignIn: () => ipcRenderer.invoke('loftProfiles:cancelSignIn'),
  refreshAuth: () => ipcRenderer.invoke('loftProfiles:refreshAuth'),
  signOutCurrent: () => ipcRenderer.invoke('loftProfiles:signOutCurrent'),
  selectOrg: (args) => ipcRenderer.invoke('loftProfiles:selectOrg', args),
  openCloudConsole: (args) => ipcRenderer.invoke('loftProfiles:openCloudConsole', args),
  accountDeletionPreview: () => ipcRenderer.invoke('loftProfiles:accountDeletionPreview'),
  accountDeletionStart: (args) => ipcRenderer.invoke('loftProfiles:accountDeletionStart', args)
} satisfies PreloadApi['orcaProfiles']
