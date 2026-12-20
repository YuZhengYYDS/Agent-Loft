import { redactRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { LoftdManagedRecoveryResult } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { recoverInterruptedLoftdActivation } from '../activation/loftd-activation-recovery'
import { managedLoftdSlot, resolveLinkedLoftdContext } from './loftd-managed-runtime-context'

import { refreshMaintainedLoftdPairing } from './loftd-maintenance-pairing-refresh'
import type { LifecycleArgs } from './loftd-managed-lifecycle'
import { withManagedLoftdLifecycle, followLaunchedServerPort } from './loftd-managed-lifecycle'

export async function recoverManagedLoftdEnvironment(
  userDataPath: string,
  args: LifecycleArgs & { acceptChangedState?: boolean }
): Promise<LoftdManagedRecoveryResult> {
  return await withManagedLoftdLifecycle(
    userDataPath,
    args.selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedLoftdContext(environment, deployment, args.signal)
      const result = await recoverInterruptedLoftdActivation({
        ...managedLoftdSlot(context, deployment.remotePort, args.signal),
        acceptChangedState: args.acceptChangedState === true
      })
      if (result.outcome !== 'recovered') {
        return result
      }
      const updated = result.readiness
        ? await refreshMaintainedLoftdPairing(userDataPath, environment.id, result.readiness)
        : environment
      if (result.activeVersion) {
        await followLaunchedServerPort(userDataPath, environment.id)
      }
      return {
        outcome: 'recovered',
        resolution: result.resolution,
        activeVersion: result.activeVersion,
        environment: redactRuntimeEnvironment(updated)
      }
    }
  )
}
