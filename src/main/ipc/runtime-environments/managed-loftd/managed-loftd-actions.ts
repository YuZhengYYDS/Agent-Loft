import {
  cancelManagedLoftdStop,
  forgetManagedLoftdEnvironment,
  forgetRedundantManagedLoftdEnvironment,
  stopManagedLoftdEnvironment
} from '../../../managed-server/lifecycle/loftd-runtime-decommission'
import { getManagedLoftdRuntimeStatus } from '../../../managed-server/lifecycle/loftd-runtime-status'
import { recoverManagedLoftdEnvironment } from '../../../managed-server/lifecycle/loftd-managed-recovery'
import { rollbackManagedLoftdEnvironment } from '../../../managed-server/lifecycle/loftd-managed-rollback'
import { updateManagedLoftdEnvironment } from '../../../managed-server/lifecycle/loftd-runtime-maintenance'
import { getLoftdSshDeployment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { resolveEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import type {
  LoftdManagedRestartResult,
  LoftdManagedStaleLockReclaimRequest,
  LoftdManagedStaleLockReclaimResult
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { restartManagedLoftdEnvironment } from '../../../managed-server/lifecycle/loftd-managed-launch-session'
import { forgetManagedLoftdAutomaticFailures } from '../../../managed-server/lifecycle/loftd-managed-tunnel'
import { runManagedLoftdStaleLockReclaim } from '../../../managed-server/lifecycle/loftd-managed-stale-lock-reclaim'
import { clearLaunchSessionNote } from './runtime-environment-managed-tunnel'
import { forgetLaunchSessionVerdict } from '../../ssh/ssh-host-launch-session-note'
import {
  liftUserHoldsForServerAction,
  resumeRuntimeEnvironmentStatus
} from '../../ssh/ssh-host-user-disconnect'
import { releaseUnlinkedHostTransport } from '../../ssh/ssh-session-teardown'
import { forgetWslHostEnvironment } from '../../wsl/wsl-host-forget'
import type { ManagedServerActions } from '../../../runtime/hosts/management/managed-server-actions-registry'
import {
  retireRemovedRuntimeEnvironment,
  type RemovedServerStore
} from '../catalog/runtime-environment-removal-cleanup'

export type ManagedLoftdActionOptions = {
  getUserDataPath: () => string
  getActiveEnvironmentId: () => string | null | undefined
  invalidateTransport: (environmentId: string) => Promise<void> | void
  clearHostServerNotes: (sshTargetId: string, environmentId: string) => void
  clearHostServerStatus: (sshTargetId: string) => void
  store: RemovedServerStore
}

export function createManagedLoftdActions(
  options: ManagedLoftdActionOptions
): ManagedServerActions {
  const userDataPath = options.getUserDataPath
  const unlinkPolicy = {
    isActiveEnvironment: (environmentId: string) =>
      options.getActiveEnvironmentId() === environmentId,
    retireLocalState: (environmentId: string) =>
      retireRemovedRuntimeEnvironment(
        environmentId,
        options.invalidateTransport,
        options.store,
        userDataPath()
      ),
    releaseHostTransport: releaseUnlinkedHostTransport
  }
  return {
    status: (selector, options) =>
      getManagedLoftdRuntimeStatus(userDataPath(), selector, undefined, options),
    update: (selector, force, pastLiveTerminals, endInProcessTerminals) =>
      asExplicitServerAction(userDataPath(), selector, async () => {
        const result = await updateManagedLoftdEnvironment(userDataPath(), {
          selector,
          force,
          ...(pastLiveTerminals ? { pastLiveTerminals } : {}),
          ...(endInProcessTerminals === true ? { endInProcessTerminals } : {})
        })
        if (result.outcome === 'updated') {
          await options.invalidateTransport(result.environment.id)
        }
        if (result.outcome !== 'deferred') {
          const targetId = getLoftdSshDeployment(result.environment)?.sshTargetId
          if (targetId) {
            options.clearHostServerNotes(targetId, result.environment.id)
          }
        }
        return result
      }),
    rollback: (selector) =>
      asExplicitServerAction(userDataPath(), selector, async () => {
        const result = await rollbackManagedLoftdEnvironment(userDataPath(), { selector })
        if (result.outcome === 'rolled-back') {
          await options.invalidateTransport(result.environment.id)
        }
        return result
      }),
    recover: (selector, acceptChangedState) =>
      asExplicitServerAction(userDataPath(), selector, async () => {
        const result = await recoverManagedLoftdEnvironment(userDataPath(), {
          selector,
          acceptChangedState: acceptChangedState === true
        })
        if (result.outcome === 'recovered' && result.activeVersion) {
          await options.invalidateTransport(result.environment.id)
        }
        return result
      }),
    stop: async (selector) => {
      const result = await stopManagedLoftdEnvironment(userDataPath(), { selector }, unlinkPolicy)
      if (result.outcome === 'unlinked') {
        options.clearHostServerStatus(result.sshTargetId)
      }
      return result
    },
    cancelStop: async (selector) => await cancelManagedLoftdStop(userDataPath(), { selector }),
    forget: async (selector) => {
      const wslHost = await forgetWslHostEnvironment(userDataPath(), selector, unlinkPolicy)
      if (wslHost) {
        return wslHost
      }
      const result = await forgetManagedLoftdEnvironment(userDataPath(), { selector }, unlinkPolicy)
      if (result.outcome === 'forgotten' && result.sshTargetId) {
        options.clearHostServerStatus(result.sshTargetId)
      }
      return result
    },
    forgetRedundant: async (selector) => {
      const result = await forgetRedundantManagedLoftdEnvironment(
        userDataPath(),
        { selector },
        unlinkPolicy
      )
      if (result.outcome === 'forgotten' && result.sshTargetId) {
        options.clearHostServerStatus(result.sshTargetId)
      }
      return result
    }
  }
}

export async function restartManagedLoftd(
  options: ManagedLoftdActionOptions,
  selector: string
): Promise<LoftdManagedRestartResult> {
  return asExplicitServerAction(options.getUserDataPath(), selector, async () => {
    const result = await restartManagedLoftdEnvironment(options.getUserDataPath(), selector)
    if (result.outcome === 'restarted') {
      await reconnectRestartedManagedLoftd(options, result.environmentId)
    }
    return result
  })
}

export async function reclaimManagedLoftdStaleLock(
  options: ManagedLoftdActionOptions,
  selector: string,
  request: LoftdManagedStaleLockReclaimRequest
): Promise<LoftdManagedStaleLockReclaimResult> {
  const result = await runManagedLoftdStaleLockReclaim(options.getUserDataPath(), selector, request)
  // Reconnect also replaces stale-lock feedback when no process had started.
  if (result.status === 'reclaimed') {
    await reconnectRestartedManagedLoftd(options, result.environmentId)
  }
  return result
}

async function reconnectRestartedManagedLoftd(
  options: ManagedLoftdActionOptions,
  environmentId: string
): Promise<void> {
  await options.invalidateTransport(environmentId)
  const environment = await resolveEnvironment(options.getUserDataPath(), environmentId)
  const targetId = getLoftdSshDeployment(environment)?.sshTargetId
  if (targetId) {
    options.clearHostServerNotes(targetId, environmentId)
    forgetLaunchSessionVerdict(targetId)
    clearLaunchSessionNote(targetId, environmentId)
  }
}

/** A user's Update, Rollback, Recover or Restart is a Connect: it re-arms automatic starts and lifts a Disconnect. */
async function asExplicitServerAction<T>(
  userDataPath: string,
  selector: string,
  action: () => Promise<T>
): Promise<T> {
  let lifted: string[] = []
  try {
    const environment = await resolveEnvironment(userDataPath, selector)
    forgetManagedLoftdAutomaticFailures(userDataPath, environment.id)
    lifted = await liftUserHoldsForServerAction(environment)
  } catch {
    // An unknown selector fails in the action itself with its own error.
  }
  try {
    // `action` includes its transport invalidation, so resumed status never probes the old transport.
    return await action()
  } finally {
    await resumeLiftedStatus(lifted)
  }
}

async function resumeLiftedStatus(environmentIds: readonly string[]): Promise<void> {
  try {
    await resumeRuntimeEnvironmentStatus(environmentIds)
  } catch (error) {
    // A server removed during the action has no status to resume; keep the action's own result.
    console.warn('[managed-loftd] Could not resume status after an explicit action:', error)
  }
}
