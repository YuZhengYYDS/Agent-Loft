/** Capture runs only after the incumbent's confirmed exit: a live SQLite WAL is not a backup boundary. */
import { execOrcadStateMutationOr } from '../host-state/loftd-state-mutation-exec'
import { orcadSnapshotsRoot } from '../host-state/loftd-snapshot-room'
import {
  captureOrcadStateSnapshotCommand,
  parseOrcadSnapshotCapture
} from '../host-state/loftd-state-snapshot'
import { orcadSnapshotFailureReason } from '../host-state/loftd-state-snapshot-space'
import { orcadRemoteBaseDir } from '../install/loftd-remote-windows-node'
import type { OrcadActivationRecord, OrcadStateSnapshot } from './loftd-activation-record'
import type { OrcadActivateTransaction } from './loftd-activation-transaction'
import { orcadSnapshotPath } from './loftd-incumbent-recovery'
import type { OrcadSlotOptions } from './loftd-recovery-slot'

export type OrcadActivationSnapshotCapture =
  | { state: 'captured' | 'empty'; snapshot: OrcadStateSnapshot | null }
  | { state: 'failed'; reason: string | null }

export async function captureOrcadActivationSnapshot(
  options: OrcadSlotOptions,
  transaction: Pick<OrcadActivateTransaction, 'snapshot' | 'candidateVersion' | 'startedAt'>,
  recordBefore: OrcadActivationRecord
): Promise<OrcadActivationSnapshotCapture> {
  const { dirName } = transaction.snapshot
  const output = await execOrcadStateMutationOr(
    options,
    captureOrcadStateSnapshotCommand(
      options.host,
      options.userDataDir,
      orcadSnapshotPath(options, dirName),
      orcadRemoteBaseDir(options.host, options.remoteHome),
      {
        snapshotsRoot: orcadSnapshotsRoot(options),
        keep: [dirName, ...(recordBefore.snapshot ? [recordBefore.snapshot.dirName] : [])]
      }
    ),
    'FAILED'
  )
  const state = parseOrcadSnapshotCapture(output)
  if (state === 'failed') {
    return { state, reason: orcadSnapshotFailureReason(output) }
  }
  return {
    state,
    snapshot:
      state === 'captured'
        ? {
            dirName,
            takenBeforeVersion: transaction.candidateVersion,
            readableByVersion: recordBefore.active,
            takenAt: transaction.startedAt
          }
        : null
  }
}
