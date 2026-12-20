import type {
  AccountDeletionPreviewResult,
  AccountDeletionStartArgs,
  AccountDeletionStartResult
} from '../../../shared/loft-profiles/account-deletion'
import type {
  LoftCloudSignInProgress,
  ConnectCurrentLoftProfileResult,
  CreateCloudLinkedLoftProfileArgs,
  CreateCloudLinkedLoftProfileResult,
  CreateLocalLoftProfileArgs,
  CreateLocalLoftProfileResult,
  FindLoftProfileProjectsByPathArgs,
  FindLoftProfileProjectsByPathResult,
  LoftProfileAuthStatus,
  LoftProfileListResult,
  RefreshCurrentLoftProfileAuthResult,
  SelectLoftProfileOrgArgs,
  SelectLoftProfileOrgResult,
  SignOutCurrentLoftProfileResult,
  SwitchLoftProfileArgs,
  SwitchLoftProfileResult,
  TransferLoftProfileProjectArgs,
  TransferLoftProfileProjectResult
} from '../../../shared/loft-profiles/loft-profiles'
import type {
  LoftCloudConsoleOpenArgs,
  LoftCloudConsoleOpenResult
} from '../../../shared/loft-cloud-console'

export type LoftProfileApi = {
  /** True when main detected an OS managed policy at birth, before async authStatus resolves. */
  initialManagedDevice?: boolean
  list: () => Promise<LoftProfileListResult>
  authStatus: () => Promise<LoftProfileAuthStatus>
  /** Fires when main changed the stored auth status on its own (e.g. a revoked session). */
  onAuthStatusChanged: (callback: () => void) => () => void
  createLocal: (args?: CreateLocalLoftProfileArgs) => Promise<CreateLocalLoftProfileResult>
  createCloudLinked: (
    args?: CreateCloudLinkedLoftProfileArgs
  ) => Promise<CreateCloudLinkedLoftProfileResult>
  switchProfile: (args: SwitchLoftProfileArgs) => Promise<SwitchLoftProfileResult>
  transferProject: (
    args: TransferLoftProfileProjectArgs
  ) => Promise<TransferLoftProfileProjectResult>
  findProjectProfiles: (
    args: FindLoftProfileProjectsByPathArgs
  ) => Promise<FindLoftProfileProjectsByPathResult>
  connectCurrent: () => Promise<ConnectCurrentLoftProfileResult>
  signInProgress: () => Promise<LoftCloudSignInProgress | null>
  onSignInProgressChanged: (
    callback: (progress: LoftCloudSignInProgress | null) => void
  ) => () => void
  cancelSignIn: () => Promise<void>
  refreshAuth: () => Promise<RefreshCurrentLoftProfileAuthResult>
  signOutCurrent: () => Promise<SignOutCurrentLoftProfileResult>
  selectOrg: (args: SelectLoftProfileOrgArgs) => Promise<SelectLoftProfileOrgResult>
  /** Opens a web console page in the system browser, signed in when auth issues a ticket. */
  openCloudConsole: (args: LoftCloudConsoleOpenArgs) => Promise<LoftCloudConsoleOpenResult>
  accountDeletionPreview: () => Promise<AccountDeletionPreviewResult>
  accountDeletionStart: (args: AccountDeletionStartArgs) => Promise<AccountDeletionStartResult>
}
