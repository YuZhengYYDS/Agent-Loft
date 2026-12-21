import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type {
  LoftCloudSignInProgress,
  LoftProfileAuthStatus,
  LoftProfileListResult
} from '../../../shared/loft-profiles/loft-profiles'
import { getLoftProfileListState } from '../../loft-profiles/profile-index-store'
import { isMultiProfileUiEnabled } from '../../loft-profiles/profile-ui-scope'
import type { LoftAccountService } from '../../loft-profiles/loft-account-service'
import { onLoftCloudSessionInvalidated } from '../../loft-profiles/cloud-session/profile-cloud-session-invalidation'
import {
  broadcastLoftProfileAuthStatusChanged,
  broadcastLoftProfileSignInProgressChanged,
  broadcastTeamPolicyChanges
} from './loft-profile-auth-status-broadcast'
import {
  getLoftCloudSignInProgress,
  onLoftCloudSignInProgressChanged
} from '../../loft-profiles/cloud-auth/profile-cloud-sign-in-progress'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'
import type { RegisterLoftProfileHandlersOptions } from './loft-profile-action-handlers'

const LOFT_PROFILE_ACTION_IPC_CHANNELS = [
  'loftProfiles:createLocal',
  'loftProfiles:switch',
  'loftProfiles:transferProject',
  'loftProfiles:findProjectProfiles',
  'loftProfiles:connectCurrent',
  'loftProfiles:cancelSignIn',
  'loftProfiles:createCloudLinked',
  'loftProfiles:refreshAuth',
  'loftProfiles:signOutCurrent',
  'loftProfiles:selectOrg',
  'loftProfiles:openCloudConsole'
] as const

const LOFT_PROFILE_ACCOUNT_DELETION_IPC_CHANNELS = [
  'loftProfiles:accountDeletionPreview',
  'loftProfiles:accountDeletionStart'
] as const

export function registerLoftProfileHandlers(
  store: Store,
  loftAccount: LoftAccountService,
  options: RegisterLoftProfileHandlersOptions = {}
): void {
  ipcMain.handle('loftProfiles:list', (): LoftProfileListResult => ({
    ...getLoftProfileListState(),
    multiProfileUi: isMultiProfileUiEnabled()
  }))

  ipcMain.handle('loftProfiles:authStatus', (): LoftProfileAuthStatus =>
    loftAccount.getAuthStatus()
  )

  ipcMain.handle('loftProfiles:signInProgress', (): LoftCloudSignInProgress | null =>
    getLoftCloudSignInProgress()
  )

  // Push background invalidation; re-entering onAuthMutation would loop into the relay coordinator that just failed.
  onLoftCloudSessionInvalidated(broadcastLoftProfileAuthStatusChanged)
  broadcastTeamPolicyChanges()
  onLoftCloudSignInProgressChanged(broadcastLoftProfileSignInProgressChanged)

  registerLazyIpcHandleGroup(LOFT_PROFILE_ACTION_IPC_CHANNELS, async (ipc) => {
    const { registerLoftProfileActionHandlers } = await import('./loft-profile-action-handlers')
    registerLoftProfileActionHandlers(store, loftAccount, options, ipc)
  })

  registerLazyIpcHandleGroup(LOFT_PROFILE_ACCOUNT_DELETION_IPC_CHANNELS, async (ipc) => {
    const { registerLoftProfileAccountDeletionHandlers } =
      await import('./loft-profile-account-deletion-handlers')
    registerLoftProfileAccountDeletionHandlers(loftAccount, ipc)
  })
}
