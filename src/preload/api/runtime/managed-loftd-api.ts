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
  deploy: (args) => ipcRenderer.invoke('runtimeEnvironments:deployOrcad', args),
  getStatus: (args) => ipcRenderer.invoke('runtimeEnvironments:getOrcadStatus', args),
  update: (args) => ipcRenderer.invoke('runtimeEnvironments:updateOrcad', args),
  rollback: (args) => ipcRenderer.invoke('runtimeEnvironments:rollbackOrcad', args),
  recover: (args) => ipcRenderer.invoke('runtimeEnvironments:recoverOrcad', args),
  restart: (args) => ipcRenderer.invoke('runtimeEnvironments:restartOrcad', args),
  reclaimStaleLock: (args) => ipcRenderer.invoke('runtimeEnvironments:reclaimOrcadStaleLock', args),
  stop: (args) => ipcRenderer.invoke('runtimeEnvironments:stopOrcad', args),
  cancelStop: (args) => ipcRenderer.invoke('runtimeEnvironments:cancelOrcadStop', args),
  forget: (args) => ipcRenderer.invoke('runtimeEnvironments:forgetOrcad', args),
  linkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:linkSshAccess', args),
  unlinkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:unlinkSshAccess', args),
  convertSshHost: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:convertSshHostToManagedOrcad', args),
  listPendingMigrations: () => ipcRenderer.invoke('runtimeEnvironments:listPendingOrcadMigrations'),
  previewDeltaMove: (args) => ipcRenderer.invoke('runtimeEnvironments:previewOrcadDeltaMove', args),
  moveDelta: (args) => ipcRenderer.invoke('runtimeEnvironments:moveOrcadDelta', args),
  keepServerVersion: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:keepOrcadServerVersion', args),
  allowMoveLeavingBehind: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:allowOrcadMoveLeavingBehind', args)
}
