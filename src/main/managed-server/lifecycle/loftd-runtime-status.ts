import type { LoftdManagedRuntimeStatus } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { runTargetLifecycle } from '../../ipc/ssh/ssh-target-lifecycle-queue'
import type { LoftdActivationTransaction } from '../activation/loftd-activation-transaction'
import { readLoftdActivationTransaction } from '../activation/loftd-activation-transaction-store'
import {
  requireManagedLoftdEnvironment,
  resolveLinkedLoftdContext
} from './loftd-managed-runtime-context'
import { currentManagedLoftdUpdateDeferral } from './loftd-managed-update-deferrals'
import { findIncompleteManagedLoftdMigration } from './loftd-managed-migration-status'
import { collectManagedTerminalCensus } from './loftd-terminal-census-client'
import { UNVERIFIABLE_LOFTD_TERMINAL_CENSUS } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import { LOFTD_HOST_APP_VERSION } from '../activation/loftd-host-version-admission'
import { bundledManagedLoftdVersion } from './loftd-managed-auto-update'
import { availableManagedLoftdUpdate } from './loftd-managed-update-decision'

/** Read host records without repairing them. */
export async function getManagedLoftdRuntimeStatus(
  userDataPath: string,
  selector: string,
  signal?: AbortSignal,
  options: { terminalCensus?: boolean } = {}
): Promise<LoftdManagedRuntimeStatus> {
  const { environment, deployment } = await requireManagedLoftdEnvironment(userDataPath, selector)
  const { status, record, serverTarget } = await runTargetLifecycle(
    deployment.sshTargetId,
    async () => {
      const context = await resolveLinkedLoftdContext(environment, deployment, signal)
      const record = context.activationRecord
      const transaction = await readLoftdActivationTransaction({
        conn: context.connection,
        host: context.host,
        remoteHome: context.remoteHome,
        hostLayout: context.hostLayout,
        signal
      })
      const status: LoftdManagedRuntimeStatus = {
        environmentId: environment.id,
        sshTargetId: context.target.id,
        activeVersion: record.active,
        activeAppVersion: record.active ? (record.activeAppVersion ?? null) : null,
        previousVersion: record.previous,
        activatedAt: record.activatedAt,
        rollbackAvailable: Boolean(record.previous && record.snapshot),
        recovery: transaction ? managedRecoveryStatus(transaction) : null,
        terminals:
          options.terminalCensus === false
            ? UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
            : await collectManagedTerminalCensus(userDataPath, environment, record),
        migration: migrationStatus(userDataPath, environment.id),
        deferredUpdate: currentManagedLoftdUpdateDeferral(environment.id, record)
      }
      return { status, record, serverTarget: context.serverTarget }
    }
  )
  // Outside the host queue: hashing the local template must not hold up host actions.
  // A local template fault hides only the offer, never the host's status.
  const candidateVersion = await bundledManagedLoftdVersion(serverTarget).catch(() => null)
  return {
    ...status,
    availableUpdate: availableManagedLoftdUpdate({
      record,
      candidateVersion,
      appVersion: LOFTD_HOST_APP_VERSION,
      deferredCandidateVersion: status.deferredUpdate?.candidateVersion ?? null
    })
  }
}

function managedRecoveryStatus(
  transaction: LoftdActivationTransaction
): NonNullable<LoftdManagedRuntimeStatus['recovery']> {
  switch (transaction.operation) {
    case 'activate':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.candidateVersion,
        startedAt: transaction.startedAt
      }
    case 'rollback':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.targetVersion,
        startedAt: transaction.startedAt
      }
    case 'decommission':
      return {
        operation: transaction.operation,
        phase: transaction.phase,
        version: transaction.activeVersion,
        startedAt: transaction.startedAt
      }
  }
}

function migrationStatus(
  userDataPath: string,
  environmentId: string
): LoftdManagedRuntimeStatus['migration'] {
  const migration = findIncompleteManagedLoftdMigration(userDataPath, environmentId)
  return migration
    ? { migrationId: migration.migrationId, phase: migration.phase, startedAt: migration.startedAt }
    : null
}
