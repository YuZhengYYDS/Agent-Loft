/** Registered destinations must abort/prove empty, then unregister before fence release so later starts cannot reclaim the host. Never-registered destinations held nothing. */
import { removeManagedLoftdEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-loftd-store'
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { KnownRuntimeEnvironment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { closeLoftdManagedTunnel } from '../../lifecycle/loftd-managed-tunnel'
import {
  abortLoftdMigrationCutover,
  type LoftdMigrationAbortResult,
  type LoftdMigrationCutoverContext,
  type LoftdMigrationDestinationCatalog
} from './loftd-migration-cutover-coordinator'
import { findLoftdMigrationSourceCutoverForTarget } from '../../../persistence/migrating-loftd-catalog/cutover-journals/loftd-migration-cutover-journal'
import {
  releaseLoftdMigrationFence,
  releaseUndeployedMigrationFence
} from '../../../ssh/migration-source/loftd-migration-source-fence'

export async function abandonLoftdConversion(args: {
  userDataPath: string
  store: LoftdMigrationCutoverContext['store']
  claims: LoftdMigrationCutoverContext['claims']
  targetId: string
  destinationFor: (environment: KnownRuntimeEnvironment) => LoftdMigrationDestinationCatalog
}): Promise<LoftdMigrationAbortResult | 'none'> {
  const cutover = findLoftdMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  // Committed delta chains resolve only through the delta flow.
  if (!cutover || cutover.supersedesMigrationId) {
    return 'none'
  }
  const isRegistered = async (id: string): Promise<boolean> =>
    (await listEnvironments(args.userDataPath)).some((entry) => entry.id === id)
  const environment = (await listEnvironments(args.userDataPath)).find(
    (entry) => entry.id === cutover.destinationEnvironmentId
  )
  if (!environment) {
    await releaseUndeployedMigrationFence({ ...args, isDestinationRegistered: isRegistered })
    return 'none'
  }
  const context = { ...args, destination: args.destinationFor(environment) }
  return abortLoftdMigrationCutover(context, cutover.migrationId, async (aborted) => {
    await closeLoftdManagedTunnel(environment.id).catch(() => undefined)
    await removeManagedLoftdEnvironment(args.userDataPath, environment.id)
    await releaseLoftdMigrationFence(context, aborted)
  })
}
