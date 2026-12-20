/** Unchanged state makes restoring the snapshot a no-op, so rollback is one atomic record write. Any doubt keeps record and snapshot. */
import { execLoftdRemote } from '../install/loftd-remote-runtime-control'
import { loftdRemoteBaseDir } from '../install/loftd-remote-windows-node'
import {
  compareLoftdStateSnapshotCommand,
  loftdSnapshotIsUnchanged
} from '../host-state/loftd-state-snapshot'
import { LOFTD_RECOVERY_CHANGED_STATE_CODE } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { errorMessage } from '../../../shared/errors/error-message'
import { withLoftdActivationLock } from './loftd-activation-lock'
import { withRolledBackVersion, type LoftdActivationRecord } from './loftd-activation-record'
import {
  readLoftdActivationRecordStrict,
  writeLoftdActivationRecord
} from './loftd-activation-record-store'
import { readLoftdActivationTransaction } from './loftd-activation-transaction-store'
import {
  initialLoftdActivationAdmissionCommand,
  parseInitialLoftdActivationAdmission
} from './loftd-initial-activation-admission'
import { loftdSnapshotPath } from './loftd-incumbent-recovery'
import type { LoftdSlotOptions } from './loftd-recovery-slot'

export type LoftdUnchangedStateRollback =
  | { outcome: 'rolled-back'; record: LoftdActivationRecord }
  /** `retry` marks a refusal another run or a later boot may clear by itself. */
  | { outcome: 'refused'; code: string; retry: boolean; reason: string }

export async function rollBackUnchangedLoftdActivation(
  options: LoftdSlotOptions,
  input: {
    /** The unusable active slot; a record that moved on is not this caller's to roll back. */
    activeVersion: string
    /** Proves the exact predecessor and names a slot dir whose runtime can run the owner probe. */
    provePredecessor: (
      record: LoftdActivationRecord
    ) => Promise<{ runtimeDir: string } | { refusal: string }>
    now?: () => Date
  }
): Promise<LoftdUnchangedStateRollback> {
  const refuse = (code: string, reason: string, retry = false): LoftdUnchangedStateRollback => ({
    outcome: 'refused',
    code,
    retry,
    reason
  })
  try {
    return await withLoftdActivationLock<LoftdUnchangedStateRollback>(
      options,
      async () => {
        if (await readLoftdActivationTransaction(options)) {
          return refuse(
            'loftd_boot_rollback_transaction_pending',
            'An interrupted activation must be reconciled first.',
            true
          )
        }
        const record = await readLoftdActivationRecordStrict(options)
        if (record.active !== input.activeVersion) {
          return refuse(
            'loftd_boot_rollback_record_changed',
            'Another run changed the activation record.',
            true
          )
        }
        if (!record.snapshot) {
          return refuse(
            'loftd_boot_rollback_snapshot_missing',
            'The activation record names no pre-activation snapshot.'
          )
        }
        const predecessor = await input.provePredecessor(record)
        if ('refusal' in predecessor) {
          return refuse('loftd_boot_rollback_no_safe_predecessor', predecessor.refusal)
        }
        const owner = parseInitialLoftdActivationAdmission(
          await execLoftdRemote(
            options,
            initialLoftdActivationAdmissionCommand(
              options.host,
              options.userDataDir,
              predecessor.runtimeDir,
              options.nodePath
            )
          )
        )
        if (owner.decision !== 'proceed') {
          return refuse(owner.code, owner.reason, true)
        }
        const snapshotDir = loftdSnapshotPath(options, record.snapshot.dirName)
        const comparison = await execLoftdRemote(
          options,
          compareLoftdStateSnapshotCommand(
            options.host,
            options.userDataDir,
            snapshotDir,
            loftdRemoteBaseDir(options.host, options.remoteHome, options.hostLayout)
          )
        ).catch(() => '')
        if (!loftdSnapshotIsUnchanged(comparison)) {
          return refuse(
            LOFTD_RECOVERY_CHANGED_STATE_CODE,
            `Profile state changed since the snapshot at ${snapshotDir} (or the comparison ` +
              'could not be made), so the previous build was not started against it. The ' +
              'snapshot is retained.'
          )
        }
        const rolledBack = withRolledBackVersion(record, (input.now ?? (() => new Date()))())
        await writeLoftdActivationRecord(options, rolledBack)
        return { outcome: 'rolled-back', record: rolledBack }
      },
      () =>
        refuse('loftd_boot_rollback_fence_held', 'Another run holds the activation fence.', true)
    )
  } catch (error) {
    return refuse(
      'loftd_boot_rollback_unverifiable',
      `The rollback preconditions could not be verified: ${errorMessage(error)}`
    )
  }
}
