import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type {
  OrcaCloudSignInProgress,
  OrcaProfileAuthStatus,
  OrcaProfileListResult
} from '../../../shared/loft-profiles/loft-profiles'
import { getOrcaProfileListState } from '../../loft-profiles/profile-index-store'
import { isMultiProfileUiEnabled } from '../../loft-profiles/profile-ui-scope'
import type { OrcaAccountService } from '../../loft-profiles/loft-account-service'
import { onOrcaCloudSessionInvalidated } from '../../loft-profiles/cloud-session/profile-cloud-session-invalidation'
import {
  broadcastOrcaProfileAuthStatusChanged,
  broadcastOrcaProfileSignInProgressChanged,
  broadcastTeamPolicyChanges
} from './loft-profile-auth-status-broadcast'
import {
  getOrcaCloudSignInProgress,
  onOrcaCloudSignInProgressChanged
} from '../../loft-profiles/cloud-auth/profile-cloud-sign-in-progress'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'
import type { RegisterOrcaProfileHandlersOptions } from './loft-profile-action-handlers'

const ORCA_PROFILE_ACTION_IPC_CHANNELS = [
  'orcaProfiles:createLocal',
  'orcaProfiles:switch',
  'orcaProfiles:transferProject',
  'orcaProfiles:findProjectProfiles',
  'orcaProfiles:connectCurrent',
  'orcaProfiles:cancelSignIn',
  'orcaProfiles:createCloudLinked',
  'orcaProfiles:refreshAuth',
  'orcaProfiles:signOutCurrent',
  'orcaProfiles:selectOrg',
  'orcaProfiles:openCloudConsole'
] as const

const ORCA_PROFILE_ACCOUNT_DELETION_IPC_CHANNELS = [
  'orcaProfiles:accountDeletionPreview',
  'orcaProfiles:accountDeletionStart'
] as const

export function registerOrcaProfileHandlers(
  store: Store,
  orcaAccount: OrcaAccountService,
  options: RegisterOrcaProfileHandlersOptions = {}
): void {
  ipcMain.handle('orcaProfiles:list', (): OrcaProfileListResult => ({
    ...getOrcaProfileListState(),
    multiProfileUi: isMultiProfileUiEnabled()
  }))

  ipcMain.handle('orcaProfiles:authStatus', (): OrcaProfileAuthStatus =>
    orcaAccount.getAuthStatus()
  )

  ipcMain.handle('orcaProfiles:signInProgress', (): OrcaCloudSignInProgress | null =>
    getOrcaCloudSignInProgress()
  )

  // Push background invalidation; re-entering onAuthMutation would loop into the relay coordinator that just failed.
  onOrcaCloudSessionInvalidated(broadcastOrcaProfileAuthStatusChanged)
  broadcastTeamPolicyChanges()
  onOrcaCloudSignInProgressChanged(broadcastOrcaProfileSignInProgressChanged)

  registerLazyIpcHandleGroup(ORCA_PROFILE_ACTION_IPC_CHANNELS, async (ipc) => {
    const { registerOrcaProfileActionHandlers } = await import('./loft-profile-action-handlers')
    registerOrcaProfileActionHandlers(store, orcaAccount, options, ipc)
  })

  registerLazyIpcHandleGroup(ORCA_PROFILE_ACCOUNT_DELETION_IPC_CHANNELS, async (ipc) => {
    const { registerOrcaProfileAccountDeletionHandlers } =
      await import('./loft-profile-account-deletion-handlers')
    registerOrcaProfileAccountDeletionHandlers(orcaAccount, ipc)
  })
}
