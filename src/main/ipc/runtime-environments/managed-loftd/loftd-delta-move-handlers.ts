import { ipcMain } from 'electron'
/** IPC for a host an older build changed after conversion: move its newer projects, or keep the server's. */
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type {
  LoftdDeltaMovePreview,
  LoftdDeltaMoveResult
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { requireManagedLoftdInfrastructure } from '../../../managed-server/lifecycle/loftd-managed-runtime-context'
import { ensureLoftdManagedTunnel } from '../../../managed-server/lifecycle/loftd-managed-tunnel'
import {
  keepLoftdServerVersion,
  runLoftdDeltaMove
} from '../../../managed-server/migration/cutover/loftd-migration-delta-move'
import { planLoftdDeltaMove } from '../../../managed-server/migration/cutover/loftd-migration-delta-plan'
import { censusHostRelayTerminalsFor } from '../../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import {
  loftdMigrationDestinationFor,
  loftdServerAutomationEnablerFor
} from '../../../managed-server/lifecycle/loftd-runtime-conversion-wiring'
import { enableMovedLoftdAutomationsForTarget } from '../../../persistence/migrating-loftd-catalog/retained-source/loftd-migration-moved-automations'
import { requiredString } from './loftd-runtime-lifecycle-handlers'
import { publishResolvedChangedHostStatus } from './runtime-environment-managed-tunnel'
import { runTargetLifecycle } from '../../ssh/ssh-target-lifecycle-queue'

export function registerLoftdDeltaMoveHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:previewOrcadDeltaMove',
    (_event, args: { sshTargetId: string }): LoftdDeltaMovePreview => {
      const { store, target } = requireChangedHost(args)
      const plan = planLoftdDeltaMove(getUserDataPath(), store, target)
      const { sshTargetId, environmentId, added, notReflected, blockers } = plan
      return { sshTargetId, environmentId, added, notReflected, blockers }
    }
  )
  ipc.handle(
    'runtimeEnvironments:moveOrcadDelta',
    async (_event, args: { sshTargetId: string }): Promise<LoftdDeltaMoveResult> => {
      const userDataPath = getUserDataPath()
      const { store, claims, target } = requireChangedHost(args)
      const environment = (await listEnvironments(userDataPath)).find(
        (entry) => entry.id === target.loftdFence?.environmentId
      )
      if (!environment) {
        throw new Error('This host’s Agent Loft server is no longer registered.')
      }
      const result = await runLoftdDeltaMove({
        userDataPath,
        store,
        claims,
        target,
        environment,
        connectDestination: async () =>
          loftdMigrationDestinationFor(
            await ensureLoftdManagedTunnel(userDataPath, environment.id)
          ),
        censusHost: censusHostRelayTerminalsFor(target),
        runTargetLifecycle
      })
      if (result.outcome === 'moved') {
        // Tunnel repair may have re-paired the server; read its current credentials.
        const paired = (await listEnvironments(userDataPath)).find(
          (entry) => entry.id === environment.id
        )
        const automationsLeftDisabled = await enableMovedLoftdAutomationsForTarget(
          userDataPath,
          target.id,
          loftdServerAutomationEnablerFor(paired ?? environment)
        ).catch((error: unknown) => {
          console.warn('[ssh] Could not re-enable moved automations:', error)
          return 0
        })
        publishResolvedChangedHostStatus(target, environment.id, automationsLeftDisabled)
      }
      return result
    }
  )
  ipc.handle(
    'runtimeEnvironments:keepOrcadServerVersion',
    async (_event, args: { sshTargetId: string }): Promise<void> => {
      const { store, claims, target, environmentId } = requireChangedHost(args)
      await runTargetLifecycle(target.id, () =>
        keepLoftdServerVersion({ userDataPath: getUserDataPath(), store, claims, target })
      )
      publishResolvedChangedHostStatus(target, environmentId)
    }
  )
}

function requireChangedHost(args: { sshTargetId: string } | undefined) {
  const sshTargetId = requiredString(args?.sshTargetId, 'SSH target')
  const { targetStore, claims } = requireManagedLoftdInfrastructure()
  const store = targetStore.getLoftdMigrationSource()
  const target = store.getSshTarget(sshTargetId)
  if (!target?.loftdFence?.sourceChangedAt) {
    throw new Error('This SSH host has no changes from an older Agent Loft to resolve.')
  }
  return { store, claims, target, environmentId: target.loftdFence.environmentId }
}
