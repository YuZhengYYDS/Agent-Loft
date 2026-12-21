/** Capture runs only after the incumbent's confirmed exit: a live SQLite WAL is not a backup boundary. */
import { execLoftdStateMutationOr } from '../host-state/loftd-state-mutation-exec'
import { loftdSnapshotsRoot } from '../host-state/loftd-snapshot-room'
import {
  captureLoftdStateSnapshotCommand,
  parseLoftdSnapshotCapture
} from '../host-state/loftd-state-snapshot'
import { loftdSnapshotFailureReason } from '../host-state/loftd-state-snapshot-space'
import { loftdRemoteBaseDir } from '../install/loftd-remote-windows-node'
import type { LoftdActivationRecord, LoftdStateSnapshot } from './loftd-activation-record'
import type { LoftdActivateTransaction } from './loftd-activation-transaction'
import { loftdSnapshotPath } from './loftd-incumbent-recovery'
import type { LoftdSlotOptions } from './loftd-recovery-slot'

export type LoftdActivationSnapshotCapture =
  | { state: 'captured' | 'empty'; snapshot: LoftdStateSnapshot | null }
  | { state: 'failed'; reason: string | null }

export async function captureLoftdActivationSnapshot(
  options: LoftdSlotOptions,
  transaction: Pick<LoftdActivateTransaction, 'snapshot' | 'candidateVersion' | 'startedAt'>,
  recordBefore: LoftdActivationRecord
): Promise<LoftdActivationSnapshotCapture> {
  const { dirName } = transaction.snapshot
  const output = await execLoftdStateMutationOr(
    options,
    captureLoftdStateSnapshotCommand(
      options.host,
      options.userDataDir,
      loftdSnapshotPath(options, dirName),
      loftdRemoteBaseDir(options.host, options.remoteHome, options.hostLayout),
      {
        snapshotsRoot: loftdSnapshotsRoot(options),
        keep: [dirName, ...(recordBefore.snapshot ? [recordBefore.snapshot.dirName] : [])]
      },
      transaction.snapshot.scope ?? 'members'
    ),
    'FAILED'
  )
  const state = parseLoftdSnapshotCapture(output)
  if (state === 'failed') {
    return { state, reason: loftdSnapshotFailureReason(output) }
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
