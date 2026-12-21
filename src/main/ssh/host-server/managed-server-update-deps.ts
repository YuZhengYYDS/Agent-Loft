import { LOFTD_HOST_APP_VERSION } from '../../managed-server/activation/loftd-host-version-admission'
import type { ManagedServerUpdateDeps } from './managed-server-update-check'
import { autoUpdateManagedLoftdEnvironment } from '../../managed-server/lifecycle/loftd-managed-auto-update'
import { requireManagedLoftdTargetStore } from '../../managed-server/lifecycle/loftd-managed-runtime-context'
import {
  loftdUpdateFailedThisLaunch,
  recordLoftdUpdateFailedThisLaunch
} from '../../managed-server/lifecycle/loftd-managed-update-failure-memory'

export function managedServerUpdateDeps(userDataPath: string): ManagedServerUpdateDeps {
  const registry = requireManagedLoftdTargetStore()
  const appVersion = LOFTD_HOST_APP_VERSION
  return {
    autoUpdate: async (environmentId, options) =>
      await autoUpdateManagedLoftdEnvironment(userDataPath, {
        environmentId,
        appVersion,
        ...options
      }),
    // Re-read the store: caller snapshots may predate an overlapping check's failure.
    recordedUpdateFailure: (target) => {
      const failure = (registry.getTarget(target.id) ?? target).managedServerUpdateFailure
      return failure?.appVersion === appVersion ? failure.reason : null
    },
    // Only attempted failures suppress retry; keep launch-only state out of peer-published SshTarget.
    failedThisLaunch: (target) => loftdUpdateFailedThisLaunch({ kind: 'ssh', id: target.id }),
    recordUpdateFailure: (target, reason) => {
      recordLoftdUpdateFailedThisLaunch(
        { kind: 'ssh', id: target.id },
        { code: 'loftd_update_failed', reason }
      )
      registry.updateTarget(target.id, { managedServerUpdateFailure: { reason, appVersion } })
    },
    clearUpdateFailure: (target) => {
      registry.updateTarget(target.id, { managedServerUpdateFailure: undefined })
    }
  }
}
