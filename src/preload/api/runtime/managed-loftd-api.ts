/** Managed orcad servers over SSH; desktop-only, so web clients leave it undefined. */
import { ipcRenderer } from 'electron'
import type {
  LoftdDeltaMovePreview,
  LoftdDeltaMoveResult,
  LoftdManagedCancelStopResult,
  LoftdManagedConversionResult,
  LoftdManagedDeployResult,
  LoftdManagedForgetResult,
  LoftdManagedPastLiveTerminals,
  LoftdManagedPendingMigrationRow,
  LoftdManagedRecoveryResult,
  LoftdManagedRestartResult,
  LoftdManagedStaleLockReclaimRequest,
  LoftdManagedStaleLockReclaimResult,
  LoftdManagedRollbackResult,
  LoftdManagedRuntimeStatus,
  LoftdManagedStopResult
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import type { PublicKnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type {
  RuntimeSshAccessLinkRequest,
  RuntimeSshAccessUnlinkRequest
} from '../../../shared/remote-runtime/host-catalog/runtime-ssh-access'

export type ManagedLoftdPreloadApi = {
  deploy: (args: {
    name: string
    sshTargetId: string
    force?: boolean
  }) => Promise<LoftdManagedDeployResult>
  getStatus: (args: { selector: string }) => Promise<LoftdManagedRuntimeStatus>
  update: (args: {
    selector: string
    force?: boolean
    pastLiveTerminals?: LoftdManagedPastLiveTerminals
  }) => Promise<LoftdManagedDeployResult>
  rollback: (args: { selector: string }) => Promise<LoftdManagedRollbackResult>
  recover: (args: {
    selector: string
    /** Restore the snapshot over state a rejected build changed; see ORCAD_RECOVERY_CHANGED_STATE_CODE. */
    acceptChangedState?: boolean
  }) => Promise<LoftdManagedRecoveryResult>
  /** Restarts from this client's SSH session; refused while terminals run. */
  restart: (args: { selector: string }) => Promise<LoftdManagedRestartResult>
  /** Without `yes`, only reports whether the host's instance lock may be cleared. */
  reclaimStaleLock: (
    args: { selector: string } & LoftdManagedStaleLockReclaimRequest
  ) => Promise<LoftdManagedStaleLockReclaimResult>
  stop: (args: { selector: string }) => Promise<LoftdManagedStopResult>
  cancelStop: (args: { selector: string }) => Promise<LoftdManagedCancelStopResult>
  forget: (args: { selector: string }) => Promise<LoftdManagedForgetResult>
  linkSshAccess: (args: RuntimeSshAccessLinkRequest) => Promise<PublicKnownRuntimeEnvironment>
  unlinkSshAccess: (args: RuntimeSshAccessUnlinkRequest) => Promise<PublicKnownRuntimeEnvironment>
  convertSshHost: (args: {
    sshTargetId: string
    name: string
  }) => Promise<LoftdManagedConversionResult>
  listPendingMigrations: () => Promise<LoftdManagedPendingMigrationRow[]>
  previewDeltaMove: (args: { sshTargetId: string }) => Promise<LoftdDeltaMovePreview>
  moveDelta: (args: { sshTargetId: string }) => Promise<LoftdDeltaMoveResult>
  keepServerVersion: (args: { sshTargetId: string }) => Promise<void>
  /** "Move anyway": the next connect leaves what can't move on this desktop. */
  allowMoveLeavingBehind: (args: { sshTargetId: string }) => Promise<void>
}

export const managedLoftdApi: ManagedLoftdPreloadApi = {
  deploy: (args) => ipcRenderer.invoke('runtimeEnvironments:deployLoftd', args),
  getStatus: (args) => ipcRenderer.invoke('runtimeEnvironments:getLoftdStatus', args),
  update: (args) => ipcRenderer.invoke('runtimeEnvironments:updateLoftd', args),
  rollback: (args) => ipcRenderer.invoke('runtimeEnvironments:rollbackLoftd', args),
  recover: (args) => ipcRenderer.invoke('runtimeEnvironments:recoverLoftd', args),
  restart: (args) => ipcRenderer.invoke('runtimeEnvironments:restartLoftd', args),
  reclaimStaleLock: (args) => ipcRenderer.invoke('runtimeEnvironments:reclaimLoftdStaleLock', args),
  stop: (args) => ipcRenderer.invoke('runtimeEnvironments:stopLoftd', args),
  cancelStop: (args) => ipcRenderer.invoke('runtimeEnvironments:cancelLoftdStop', args),
  forget: (args) => ipcRenderer.invoke('runtimeEnvironments:forgetLoftd', args),
  linkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:linkSshAccess', args),
  unlinkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:unlinkSshAccess', args),
  convertSshHost: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:convertSshHostToManagedLoftd', args),
  listPendingMigrations: () => ipcRenderer.invoke('runtimeEnvironments:listPendingLoftdMigrations'),
  previewDeltaMove: (args) => ipcRenderer.invoke('runtimeEnvironments:previewLoftdDeltaMove', args),
  moveDelta: (args) => ipcRenderer.invoke('runtimeEnvironments:moveLoftdDelta', args),
  keepServerVersion: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:keepLoftdServerVersion', args),
  allowMoveLeavingBehind: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:allowLoftdMoveLeavingBehind', args)
}
