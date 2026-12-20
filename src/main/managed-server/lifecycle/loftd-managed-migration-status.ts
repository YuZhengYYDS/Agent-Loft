import {
  isRetainedLoftdMigrationSourceCutover,
  type LoftdMigrationSourceCutover
} from '../../../shared/loftd-migration/loftd-migration-source-cutover'
import {
  getLoftdSshDeployment,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { listLoftdMigrationSourceCutovers } from '../../persistence/migrating-loftd-catalog/cutover-journals/loftd-migration-cutover-journal'

type LoftdManagedPendingMigration = {
  migrationId: string
  environmentId: string
  name: string
  sshTargetId: string
  phase: LoftdMigrationSourceCutover['phase']
  startedAt: string
}

/** Unreadable journals must not look like absent migrations. */
export function listPendingManagedLoftdMigrations(
  userDataPath: string
): LoftdManagedPendingMigration[] {
  return (
    listLoftdMigrationSourceCutovers(userDataPath)
      // Committed/retained journals preserve downgrade recovery, not pending migration work.
      .filter(
        (cutover) =>
          cutover.phase !== 'source-retired' && !isRetainedLoftdMigrationSourceCutover(cutover)
      )
      .map((cutover) => ({
        migrationId: cutover.migrationId,
        environmentId: cutover.destinationEnvironmentId,
        name: cutover.destinationName,
        sshTargetId: cutover.sshTargetId,
        phase: cutover.phase,
        startedAt: cutover.startedAt
      }))
  )
}

export function findIncompleteManagedLoftdMigration(
  userDataPath: string,
  environmentId: string
): LoftdManagedPendingMigration | null {
  return (
    listPendingManagedLoftdMigrations(userDataPath).find(
      (migration) => migration.environmentId === environmentId
    ) ?? null
  )
}

export function environmentMatchesManagedLoftdCutover(
  environment: KnownRuntimeEnvironment,
  cutover: LoftdMigrationSourceCutover
): boolean {
  const deployment = getLoftdSshDeployment(environment)
  return (
    environment.id === cutover.destinationEnvironmentId &&
    environment.name === cutover.destinationName &&
    deployment?.sshTargetId === cutover.sshTargetId &&
    deployment.sshTargetGeneration === cutover.sshTargetGeneration
  )
}
