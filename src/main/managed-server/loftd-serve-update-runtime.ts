// Plain-Node runtime entrypoint loaded by `orca serve --supervise` update helpers after electron-vite replaces out/main.
export { evaluateOrcadActivation } from './activation/loftd-activation-gate'
export {
  resolveOrcadActivationReadinessTimeout,
  withOrcadActivationLock
} from './activation/loftd-activation-lock'
export { withActivatedVersion } from './activation/loftd-activation-record'
export { captureOrcadActivationSnapshot } from './activation/loftd-activation-snapshot-capture'
export {
  readOrcadCandidateProcess,
  orcadCandidateWasLastOwner,
  stopRecordedOrcadCandidate
} from './activation/loftd-foreground-candidate-process'
export { putTransactionIncumbentBack } from './activation/loftd-transaction-incumbent'
export {
  readOrcadActivationRecord,
  readOrcadActivationRecordStrict,
  writeOrcadActivationRecord
} from './activation/loftd-activation-record-store'
export { recoverInterruptedOrcadActivation } from './activation/loftd-activation-recovery'
export { writeOrcadActivationTransaction } from './activation/loftd-activation-transaction-store'
export {
  createOrcadActivationTransaction,
  withOrcadActivationCandidateProcess,
  withOrcadActivationCandidateReady,
  withOrcadActivationIncumbentStopped,
  withOrcadActivationSnapshot
} from './activation/loftd-activation-transaction-transitions'
export {
  initOrcadHeldFenceTokenFile,
  ORCAD_HELD_FENCE_TOKENS_FILE_NAME
} from './activation/loftd-held-fence-tokens'
export { orcadSnapshotPath, recoverOrcadIncumbent } from './activation/loftd-incumbent-recovery'
export { ORCAD_SHUTDOWN_DEADLINE_MS } from '../loftd/host-lifecycle/managed-stop/loftd-stop-deadlines'
export { resolveOrcadSlotIdentity } from './activation/loftd-recovery-slot'
export { rollBackUnchangedOrcadActivation } from './activation/loftd-unchanged-state-rollback'
export { orcadSnapshotsRoot } from './host-state/loftd-snapshot-room'
export { execOrcadStateMutationOr } from './host-state/loftd-state-mutation-exec'
export {
  captureOrcadStateSnapshotCommand,
  orcadSnapshotDirName,
  parseOrcadSnapshotCapture
} from './host-state/loftd-state-snapshot'
export { orcadSnapshotFailureReason } from './host-state/loftd-state-snapshot-space'
export { createLocalOrcadHostTransport } from './install/loftd-local-host-transport'
export { readRemoteOrcadBuildHash } from './install/loftd-remote-build-hash'
export { gcOldOrcadVersions } from './install/loftd-remote-gc'
export { orcadRemoteBaseDir } from './install/loftd-remote-windows-node'
export { acquireProfileStateMaintenance } from '../persistence/profile-state/access/profile-state-access'
export { ORCAD_INSTALL_MODEL, remoteInstallVersionDirRegex } from './install/remote-install-model'
export { gcRemoteNodeRuntimeStore } from './install/remote-node-runtime-store-gc'
export {
  computeRemoteInstallDir,
  isRemoteInstallComplete
} from './install/remote-versioned-install'
export { getRemoteHostPlatform } from '../ssh/remote-host/ssh-remote-platform'
