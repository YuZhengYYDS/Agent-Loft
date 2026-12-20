/** Release conversion setups stranded before staging by refused SSH forwarding. Stop any activated slot, unregister, then use undeployed-fence release; source rows remain intact for retry. */
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { removeManagedLoftdEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-loftd-store'
import { findLoftdMigrationSourceCutoverForTarget } from '../../../persistence/migrating-loftd-catalog/cutover-journals/loftd-migration-cutover-journal'
import { releaseUndeployedMigrationFence } from '../../../ssh/migration-source/loftd-migration-source-fence'
import { closeLoftdManagedTunnel } from '../../lifecycle/loftd-managed-tunnel'
import type { SshTargetLoftdClaims } from '../../../ssh/targets/ssh-target-loftd-claims'
import { withLoftdActivationLock } from '../../activation/loftd-activation-lock'
import { withDeactivatedVersionCommitted } from '../../activation/loftd-activation-record'
import {
  readLoftdActivationRecord,
  writeLoftdActivationRecord
} from '../../activation/loftd-activation-record-store'
import { managedLoftdSlot } from '../../lifecycle/loftd-managed-runtime-context'
import { resolveLoftdRemoteContext } from '../../install/loftd-remote-context'
import { loftdStopFreedTheHost } from '../../install/loftd-remote-process-control'
import { loftdSlotDir, stopLoftdSlot } from '../../activation/loftd-recovery-slot'

import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../../ssh/targets/ssh-target-registry'
import { errorMessage } from '../../../../shared/errors/error-message'

export async function releaseUnreachableLoftdSetup(args: {
  userDataPath: string
  claims: SshTargetLoftdClaims
  targetId: string
  signal?: AbortSignal
}): Promise<void> {
  const cutover = findLoftdMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  // Staged/committed destinations require their own evidence before release.
  if (cutover?.phase !== 'source-fenced') {
    return
  }
  const environmentId = cutover.destinationEnvironmentId
  await closeLoftdManagedTunnel(environmentId).catch(() => undefined)
  await stopStrandedLoftd(args.targetId, args.signal).catch((error: unknown) => {
    console.warn(`[orcad] Could not stop the unreachable setup's server: ${errorMessage(error)}`)
  })
  const isRegistered = async (id: string): Promise<boolean> =>
    (await listEnvironments(args.userDataPath)).some((entry) => entry.id === id)
  // Unregister first so an interrupted release leaves a recoverable undeployed fence.
  if (await isRegistered(environmentId)) {
    await removeManagedLoftdEnvironment(args.userDataPath, environmentId)
  }
  await releaseUndeployedMigrationFence({
    userDataPath: args.userDataPath,
    claims: args.claims,
    targetId: args.targetId,
    isDestinationRegistered: isRegistered,
    signal: args.signal
  })
}

/** Clear active only after proven slot exit; daemon terminals may outlive it. */
async function stopStrandedLoftd(targetId: string, signal?: AbortSignal): Promise<void> {
  const target = getSshTargetRegistryStore()?.getTarget(targetId)
  const connectionManager = getSshConnectionManager()
  if (!target || !connectionManager) {
    return
  }
  const context = await resolveLoftdRemoteContext(
    target,
    await connectionManager.connect(target),
    signal
  )
  if (!context.activationRecord.active) {
    return
  }
  // Port is irrelevant because this recovery never launches a slot.
  const slot = managedLoftdSlot(context, 0, signal)
  await withLoftdActivationLock(
    slot,
    async () => {
      const record = await readLoftdActivationRecord(slot)
      if (!record.active) {
        return
      }
      const stopped = await stopLoftdSlot(slot, loftdSlotDir(slot, record.active), false)
      if (loftdStopFreedTheHost(stopped)) {
        await writeLoftdActivationRecord(slot, withDeactivatedVersionCommitted(record))
      }
    },
    () => undefined
  )
}
