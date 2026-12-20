// 1.8.0 installs the managed server under `~/.agent-loft-remote`. A host a 1.7.x desktop set up keeps
// `~/.orca-remote` until a 1.8.0 desktop takes it over; only that takeover reads or writes the old layout.
import {
  LEGACY_ACTIVATION_TRANSACTION_DIR,
  LEGACY_DAEMON_ACTIVE_FILE,
  LEGACY_DAEMON_MACHINE_FILE,
  LEGACY_FENCE_OWNER_FILE,
  LEGACY_MACHINE_CLAIM_ARBITER_DIR,
  LEGACY_STATE_SNAPSHOTS_DIR
} from '../../../shared/legacy/orca-persisted-names'
import { LOFT_HOST_INSTALL_NAMES } from '../../../shared/loft-persisted-names'
import {
  LEGACY_LOFTD_INSTALL_MODEL,
  ORCAD_INSTALL_MODEL,
  type RemoteInstallModel
} from './remote-install-model'

export type LoftdHostLayout = 'loft' | 'legacy'

type LoftdHostLayoutNames = {
  model: RemoteInstallModel
  remoteDir: string
  activationRecord: string
  machineClaim: string
  machineClaimArbiter: string
  stateSnapshots: string
  activationTransactionDir: string
  fenceOwner: string
}

const LAYOUTS: Record<LoftdHostLayout, LoftdHostLayoutNames> = {
  loft: {
    model: ORCAD_INSTALL_MODEL,
    remoteDir: ORCAD_INSTALL_MODEL.remoteDir,
    activationRecord: LOFT_HOST_INSTALL_NAMES.activationRecord,
    machineClaim: LOFT_HOST_INSTALL_NAMES.machineClaim,
    machineClaimArbiter: LOFT_HOST_INSTALL_NAMES.machineClaimArbiter,
    stateSnapshots: LOFT_HOST_INSTALL_NAMES.stateSnapshots,
    activationTransactionDir: LOFT_HOST_INSTALL_NAMES.activationTransactionDir,
    fenceOwner: LOFT_HOST_INSTALL_NAMES.fenceOwner
  },
  legacy: {
    model: LEGACY_LOFTD_INSTALL_MODEL,
    remoteDir: LEGACY_LOFTD_INSTALL_MODEL.remoteDir,
    activationRecord: LEGACY_DAEMON_ACTIVE_FILE,
    machineClaim: LEGACY_DAEMON_MACHINE_FILE,
    machineClaimArbiter: LEGACY_MACHINE_CLAIM_ARBITER_DIR,
    stateSnapshots: LEGACY_STATE_SNAPSHOTS_DIR,
    activationTransactionDir: LEGACY_ACTIVATION_TRANSACTION_DIR,
    fenceOwner: LEGACY_FENCE_OWNER_FILE
  }
}

export function loftdHostLayoutNames(layout: LoftdHostLayout = 'loft'): LoftdHostLayoutNames {
  return LAYOUTS[layout]
}
