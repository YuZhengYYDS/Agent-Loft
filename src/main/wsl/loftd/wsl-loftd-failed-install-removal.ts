/** A slot this connect uploaded whose candidate then failed its start check is deleted, so the next connect re-uploads it instead of relaunching the same broken bytes. */
import { readLoftdActivationRecord } from '../../managed-server/activation/loftd-activation-record-store'
import { loftdGcPinnedDirNames } from '../../managed-server/activation/loftd-activation-record'
import {
  probeLoftdSlotReadiness,
  provenLiveDaemonVersion
} from '../../managed-server/lifecycle/loftd-managed-version-gc'
import { withLoftdActivationLock } from '../../managed-server/activation/loftd-activation-lock'
import { removeRemoteInstallVersionDir } from '../../managed-server/install/remote-install-gc'
import {
  ORCAD_INSTALL_MODEL,
  remoteInstallDirName
} from '../../managed-server/install/remote-install-model'
import { readLoftdGcTransactionPins } from '../../managed-server/activation/loftd-gc-transaction-pins'
import {
  loftdSlotDir,
  type LoftdSlotOptions
} from '../../managed-server/activation/loftd-recovery-slot'
import type { LoftdDeployResult } from '../../managed-server/install/loftd-remote-deploy'
import { isWslLoftdSlotInUse } from './wsl-loftd-slot-process-probe'

export async function removeFailedFreshWslLoftdInstall(
  slot: LoftdSlotOptions,
  deployed: LoftdDeployResult
): Promise<void> {
  if (
    deployed.outcome !== 'installed-not-activated' ||
    !deployed.startCheckFailed ||
    !deployed.freshlyInstalled
  ) {
    return
  }
  const version = deployed.fullVersion
  try {
    // Under the activation fence, so no activator can preflight or launch this slot meanwhile.
    const outcome = await withLoftdActivationLock(
      slot,
      async () => {
        if (!(await mayRemove(slot, version))) {
          return 'pinned'
        }
        const removed = await removeRemoteInstallVersionDir(
          slot.conn,
          ORCAD_INSTALL_MODEL,
          loftdSlotDir(slot, version),
          slot.host,
          { isDirLive: (dir) => isWslLoftdSlotInUse(slot, dir) }
        )
        return removed ? 'removed' : 'in-use'
      },
      () => 'fenced'
    )
    console.warn(
      outcome === 'removed'
        ? `[wsl-orcad] Removed orcad ${version}, which failed its start check after install.`
        : `[wsl-orcad] Kept failed orcad ${version} (${outcome}): it may still be in use.`
    )
  } catch (error) {
    // The connect already failed; a cleanup error must not replace its reason.
    console.warn(`[wsl-orcad] Could not remove failed orcad ${version}:`, error)
  }
}

/** The GC's pins: active, rollback target, the active daemon's build and any journaled slot. */
async function mayRemove(slot: LoftdSlotOptions, version: string): Promise<boolean> {
  const dirName = remoteInstallDirName(ORCAD_INSTALL_MODEL, version)
  const record = await readLoftdActivationRecord(slot)
  // Nothing active serves terminals; a daemon the rejected candidate left here is caught by the process probe.
  const liveDaemonVersion = record.active
    ? provenLiveDaemonVersion(await probeLoftdSlotReadiness(slot, record.active))
    : null
  if (liveDaemonVersion === undefined) {
    return false
  }
  if (loftdGcPinnedDirNames(record, liveDaemonVersion).includes(dirName)) {
    return false
  }
  const transaction = await readLoftdGcTransactionPins(slot, { callerHoldsFence: true })
  return transaction.state === 'pinned' && !transaction.dirNames.includes(dirName)
}
