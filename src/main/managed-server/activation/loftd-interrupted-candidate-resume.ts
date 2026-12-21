/** Resume through the original readiness gate before undoing: the candidate may already serve changed state, and stopping it could require operator consent before anything can serve again. */
import type { ServeReadiness } from '../../server/serve-readiness'
import {
  emptyLoftdActivationRecord,
  withActivatedVersion,
  type LoftdActivationRecord
} from './loftd-activation-record'
import { writeLoftdActivationRecord } from './loftd-activation-record-store'
import type { LoftdActivateTransaction } from './loftd-activation-transaction'
import { writeLoftdActivationTransaction } from './loftd-activation-transaction-store'
import { withLoftdActivationCandidateReady } from './loftd-activation-transaction-transitions'
import { LoftdActiveReadinessError } from './loftd-active-readiness'
import { loftdLivenessProvenExited } from '../install/loftd-remote-launch'
import {
  LOFTD_RECOVERY_CHANGED_STATE_CODE,
  type LoftdManagedRefusal
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import {
  ensureLoftdSlotServing,
  loftdSlotDir,
  resolveLoftdSlotIdentity,
  slotLiveness
} from './loftd-recovery-slot'
import type { LoftdIncumbentRecoveryOptions } from './loftd-incumbent-recovery'
import { isLoftdLaunchFailure } from './loftd-launch-failure'

/** Under the held fence, return null (or the candidate's launch failure) for undo; a refusal leaves the host untouched for an operator. */
export async function resumeInterruptedLoftdCandidate(
  options: LoftdIncumbentRecoveryOptions,
  transaction: LoftdActivateTransaction,
  /** Where the incumbent's slot lives: the 1.7.x install root during a move off it. */
  incumbentHost: LoftdIncumbentRecoveryOptions = options
): Promise<ServeReadiness | LoftdManagedRefusal | { launchFailure: Error } | null> {
  const snapshotState = transaction.snapshot.state
  const incumbent = transaction.recordBefore.active
  if (
    transaction.phase !== 'snapshot-captured' ||
    snapshotState === 'pending' ||
    // A serving incumbent holds the port and instance lock; undo keeps it.
    (incumbent !== null &&
      !loftdLivenessProvenExited(
        await slotLiveness(incumbentHost, loftdSlotDir(incumbentHost, incumbent))
      ))
  ) {
    return null
  }
  const candidate = await resolveLoftdSlotIdentity(options, transaction.candidateVersion)
  const candidateLiveness = await slotLiveness(options, candidate.remoteDir)
  // Old journals lack candidate app version, so commit would drop downgrade protection; undo a possibly serving candidate only with consent.
  if (transaction.candidateAppVersion === undefined) {
    if (loftdLivenessProvenExited(candidateLiveness) || options.acceptChangedState) {
      return null
    }
    if (candidateLiveness === 'UNKNOWN') {
      throw new Error(`Could not tell whether orcad ${transaction.candidateVersion} is running.`)
    }
    return {
      outcome: 'refused',
      verdict: 'live',
      code: LOFTD_RECOVERY_CHANGED_STATE_CODE,
      reason:
        `An older Agent Loft left version ${transaction.candidateVersion} running without finishing ` +
        'its update, and did not record which app started it, so it was neither committed nor ' +
        'stopped. Recover to stop it, restore the prelaunch snapshot and restart the previous ' +
        'build; what it changed is discarded.'
    }
  }
  // Undo must rule out an unprovable candidate before starting another slot.
  if (candidateLiveness === 'UNKNOWN') {
    return null
  }
  let readiness: ServeReadiness
  try {
    readiness = await ensureLoftdSlotServing(options, candidate)
  } catch (error) {
    // Only candidate evidence permits undo; unanswered hosts retain the fence.
    if (error instanceof LoftdActiveReadinessError && error.verdict !== 'unverifiable') {
      // Undo still follows; the failed candidate launch is a failed run all the same.
      return isLoftdLaunchFailure(error) ? { launchFailure: error } : null
    }
    throw error
  }
  const now = new Date()
  const recordAfter = resumedLoftdActivationRecord(transaction, now)
  await writeLoftdActivationTransaction(
    options,
    withLoftdActivationCandidateReady(transaction, recordAfter, now)
  )
  await writeLoftdActivationRecord(options, recordAfter)
  return readiness
}

/** The record a resumed candidate commits; a move off 1.7.x keeps no rollback target or snapshot, as a direct commit does. */
export function resumedLoftdActivationRecord(
  transaction: LoftdActivateTransaction,
  now: Date
): LoftdActivationRecord {
  const crossing = transaction.crossing !== undefined
  return withActivatedVersion(
    crossing ? emptyLoftdActivationRecord() : transaction.recordBefore,
    transaction.candidateVersion,
    transaction.snapshot.state === 'captured' && !crossing
      ? {
          dirName: transaction.snapshot.dirName,
          takenBeforeVersion: transaction.candidateVersion,
          readableByVersion: transaction.recordBefore.active,
          takenAt: transaction.startedAt
        }
      : null,
    now,
    transaction.candidateAppVersion ?? undefined
  )
}
