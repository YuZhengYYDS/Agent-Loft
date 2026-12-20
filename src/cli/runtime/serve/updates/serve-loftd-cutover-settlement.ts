/** Ends a cutover on one proven slot. */
import { join } from 'node:path'
import type { LoftdPendingActivationIntent } from '../../../../shared/remote-runtime/serve-supervisor/loftd-supervised-update-handoff'
import type { LoftdActivationLockControl } from '../../../../main/managed-server/activation/loftd-activation-lock'
import type {
  LoftdActivationRecord,
  LoftdBaseIdentity,
  LoftdStateSnapshot
} from '../../../../main/managed-server/activation/loftd-activation-record'
import type { LoftdActivateTransaction } from '../../../../main/managed-server/activation/loftd-activation-transaction'
import type {
  LoftdSlotIdentity,
  LoftdSlotOptions
} from '../../../../main/managed-server/activation/loftd-recovery-slot'
import {
  putTransactionIncumbentBack,
  readRemoteLoftdBuildHash,
  resolveLoftdSlotIdentity,
  withActivatedVersion,
  withLoftdActivationCandidateReady,
  writeLoftdActivationRecord,
  writeLoftdActivationTransaction
} from '../../../../main/managed-server/loftd-serve-update-runtime'
import { baseOutranksActiveSlot, readBaseTarballManifest } from './serve-loftd-slot-selection'
import { supervisedLoftdRecoveryOptions } from './serve-loftd-recovery-options'
import {
  clearLoftdUpdateFailureNotice,
  writeLoftdUpdateFailureNotice
} from './serve-loftd-pending-intent'

/** Identifies the build to return to on rollback, matching boot selection when a newer base tarball outranks the record. */
export async function resolveCutoverIncumbent(options: {
  appRoot: string
  fromVersion: string
  recordBefore: LoftdActivationRecord
  slotOpts: LoftdSlotOptions
}): Promise<{
  incumbent: LoftdSlotIdentity
  previousBase?: LoftdBaseIdentity
  effectiveRecordBefore: LoftdActivationRecord
}> {
  const { recordBefore, slotOpts } = options
  const base = await readBaseTarballManifest(options.appRoot)
  const incumbentIsBase = !recordBefore.active || baseOutranksActiveSlot(base, recordBefore)
  const recorded = incumbentIsBase ? base?.appVersion : recordBefore.activeAppVersion
  if (recorded !== options.fromVersion) {
    throw new Error(
      `server ${options.fromVersion} asked for the update, but the profile records ${recorded ?? 'no build'}.`
    )
  }
  if (!incumbentIsBase && recordBefore.active) {
    return {
      incumbent: await resolveLoftdSlotIdentity(slotOpts, recordBefore.active),
      effectiveRecordBefore: recordBefore
    }
  }
  if (!base) {
    throw new Error('the base tarball manifest is missing.')
  }
  const remoteDir = join(options.appRoot, 'orcad')
  const buildHash = await readRemoteLoftdBuildHash(slotOpts, remoteDir)
  return {
    incumbent: { version: base.loftdVersion, remoteDir, buildHash },
    previousBase: { loftdVersion: base.loftdVersion, buildHash },
    effectiveRecordBefore: { ...recordBefore, active: null, activeAppVersion: undefined }
  }
}

/** Journal first, then the record: a crash between the two is finished by recovery, never undone. */
export async function commitActivatedLoftdSlot(options: {
  slotOpts: LoftdSlotOptions
  userDataPath: string
  intent: LoftdPendingActivationIntent
  recordBefore: LoftdActivationRecord
  snapshot: LoftdStateSnapshot | null
  transaction: LoftdActivateTransaction
  /** The base build a first cutover replaces; boot rollback returns to it only against this identity. */
  previousBase: LoftdBaseIdentity | undefined
}): Promise<void> {
  const now = new Date()
  const recordAfter = withActivatedVersion(
    options.recordBefore,
    options.intent.candidateVersion,
    options.snapshot,
    now,
    options.intent.candidateAppVersion,
    options.previousBase
  )
  await writeLoftdActivationTransaction(
    options.slotOpts,
    withLoftdActivationCandidateReady(options.transaction, recordAfter, now)
  )
  await writeLoftdActivationRecord(options.slotOpts, recordAfter)
  // A notice from an earlier attempt at this version would contradict the commit.
  await clearLoftdUpdateFailureNotice(options.userDataPath).catch(() => undefined)
}

/**
 * The candidate never committed, so the snapshot is put back over anything it wrote, under the
 * profile's exclusive admission. If another owner is live or the restore cannot be done, fence,
 * journal and snapshot stay and nothing is started.
 */
export async function settleUnactivatedLoftdCandidate(options: {
  slotOpts: LoftdSlotOptions
  userDataPath: string
  intent: LoftdPendingActivationIntent
  transaction: LoftdActivateTransaction
  incumbent: LoftdSlotIdentity
  /** False while the candidate was never spawned, so there is no state to compare. */
  launched: boolean
  lock: LoftdActivationLockControl
  why: string
}): Promise<{ restored: true } | { restored: false; reason: string }> {
  const { intent, transaction } = options
  const failure = await putTransactionIncumbentBack(
    supervisedLoftdRecoveryOptions({ ...options.slotOpts, userDataPath: options.userDataPath }),
    options.lock,
    {
      transactionStartedAt: transaction.startedAt,
      launchedVersion: options.launched ? intent.candidateVersion : null,
      incumbent: options.incumbent,
      restoreState: options.launched ? transaction.snapshot : null,
      candidateProcess: transaction.candidateProcess
    },
    // This run saw only its own child exit; whether anything else owns the profile is probed afresh.
    false
  )
  const reason = failure
    ? `Update to ${intent.candidateAppVersion} failed (${options.why}) and candidate slot ` +
      `${intent.candidateVersion} is stopped, but the previous build was not restored: ${failure} ` +
      `The activation fence, journal and snapshot ${transaction.snapshot.dirName} are retained.`
    : `Update to ${intent.candidateAppVersion} failed and was rolled back to ${intent.fromVersion}: ${options.why}`
  await writeLoftdUpdateFailureNotice(options.userDataPath, intent.candidateAppVersion, reason)
  return failure ? { restored: false, reason } : { restored: true }
}
