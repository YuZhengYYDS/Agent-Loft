// Plain-Node runtime entrypoint loaded by `orca serve --supervise` update helpers after electron-vite replaces out/main.
export { evaluateLoftdActivation } from './activation/loftd-activation-gate'
export {
  resolveLoftdActivationReadinessTimeout,
  withLoftdActivationLock
} from './activation/loftd-activation-lock'
export { withActivatedVersion } from './activation/loftd-activation-record'
export { captureLoftdActivationSnapshot } from './activation/loftd-activation-snapshot-capture'
export {
  readLoftdCandidateProcess,
  loftdCandidateWasLastOwner,
  stopRecordedLoftdCandidate
} from './activation/loftd-foreground-candidate-process'
export { putTransactionIncumbentBack } from './activation/loftd-transaction-incumbent'
export {
  readLoftdActivationRecord,
  readLoftdActivationRecordStrict,
  writeLoftdActivationRecord
} from './activation/loftd-activation-record-store'
export { recoverInterruptedLoftdActivation } from './activation/loftd-activation-recovery'
export { writeLoftdActivationTransaction } from './activation/loftd-activation-transaction-store'
export {
  createLoftdActivationTransaction,
  withLoftdActivationCandidateProcess,
  withLoftdActivationCandidateReady,
  withLoftdActivationIncumbentStopped,
  withLoftdActivationSnapshot
} from './activation/loftd-activation-transaction-transitions'
export {
  initLoftdHeldFenceTokenFile,
  LOFTD_HELD_FENCE_TOKENS_FILE_NAME
} from './activation/loftd-held-fence-tokens'
export { loftdSnapshotPath, recoverLoftdIncumbent } from './activation/loftd-incumbent-recovery'
export { LOFTD_SHUTDOWN_DEADLINE_MS } from '../loftd/host-lifecycle/managed-stop/loftd-stop-deadlines'
export { resolveLoftdSlotIdentity } from './activation/loftd-recovery-slot'
export { rollBackUnchangedLoftdActivation } from './activation/loftd-unchanged-state-rollback'
export { loftdSnapshotsRoot } from './host-state/loftd-snapshot-room'
export { execLoftdStateMutationOr } from './host-state/loftd-state-mutation-exec'
export {
  captureLoftdStateSnapshotCommand,
  loftdSnapshotDirName,
  parseLoftdSnapshotCapture
} from './host-state/loftd-state-snapshot'
export { loftdSnapshotFailureReason } from './host-state/loftd-state-snapshot-space'
export { createLocalLoftdHostTransport } from './install/loftd-local-host-transport'
export { readRemoteLoftdBuildHash } from './install/loftd-remote-build-hash'
export { gcOldLoftdVersions } from './install/loftd-remote-gc'
export { loftdRemoteBaseDir } from './install/loftd-remote-windows-node'
export { acquireProfileStateMaintenance } from '../persistence/profile-state/access/profile-state-access'
export { ORCAD_INSTALL_MODEL, remoteInstallVersionDirRegex } from './install/remote-install-model'
export { gcRemoteNodeRuntimeStore } from './install/remote-node-runtime-store-gc'
export {
  computeRemoteInstallDir,
  isRemoteInstallComplete
} from './install/remote-versioned-install'
export { getRemoteHostPlatform } from '../ssh/remote-host/ssh-remote-platform'
