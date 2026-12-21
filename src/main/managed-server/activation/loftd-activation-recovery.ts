// Reconcile interrupted transactions to the recorded slot and state; retain the fence whenever ownership remains unproven.
import type { ServeReadiness } from '../../server/serve-readiness'
import {
  planLoftdTransactionRecovery,
  type LoftdActivateTransaction,
  type LoftdActivationTransaction,
  type LoftdHostCrossingJournal
} from './loftd-activation-transaction'
import type { LoftdActivationRecord } from './loftd-activation-record'
import {
  isEmptyLoftdActivationRecord,
  legacyLoftdHostView,
  readLegacyLoftdInstall,
  settleLegacyLoftdInstall
} from './loftd-host-crossing'
import { readLoftdActivationTransaction } from './loftd-activation-transaction-store'
import {
  readLoftdActivationRecord,
  writeLoftdActivationRecord
} from './loftd-activation-record-store'
import {
  loftdActivationFenceExists,
  withStaleLoftdActivationRecoveryLock
} from './loftd-activation-lock'
import { RemoteInstallLockBusyError } from '../install/remote-install-lock'
import {
  dataRootOwnerAdmission,
  ensureLoftdSlotServing,
  loftdSlotDir,
  resolveLoftdSlotIdentity
} from './loftd-recovery-slot'
import { reconcileLoftdDecommission } from '../lifecycle/loftd-decommission-recovery'
import { recoverFencedLoftdStop } from '../lifecycle/loftd-decommission-stop'
import {
  loftdSnapshotPath,
  recoverLoftdIncumbent,
  type LoftdIncumbentRecoveryOptions
} from './loftd-incumbent-recovery'
import type { LoftdManagedRefusal } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { resumeInterruptedLoftdCandidate } from './loftd-interrupted-candidate-resume'
import { serveCommittedCrossing } from './loftd-crossing-commit-serve'
import { legacyServerDataRoot } from '../../legacy-migration/server-data-root-names'
import { errorMessage } from '../../../shared/errors/error-message'
import { isLoftdLaunchFailure } from './loftd-launch-failure'
import {
  clearLoftdActivationFailure,
  lastLoftdActivationFailure
} from './loftd-activation-failure-note'

export type LoftdActivationRecoveryResult =
  | { outcome: 'none' }
  | { outcome: 'pending'; code: string; reason: string }
  | {
      outcome: 'recovered'
      resolution: 'committed' | 'restored-incumbent'
      activeVersion: string | null
      readiness: ServeReadiness | null
    }
  /** A launch failure behind an unverifiable refusal still ended a run. */
  | (LoftdManagedRefusal & { launchFailure?: Error })

type LoftdActivationRecoveryOptions = LoftdIncumbentRecoveryOptions

export const LOFTD_RECOVERY_UNVERIFIABLE_CODE = 'loftd_recovery_unverifiable'

/** Both pre-fence answers, read moments ago on this connect; they only skip the same two reads. */
export type LoftdActivationIdlePreRead = { transactionAbsent: boolean; fenceOpen: boolean }

export async function recoverInterruptedLoftdActivation(
  options: LoftdActivationRecoveryOptions,
  preRead?: LoftdActivationIdlePreRead
): Promise<LoftdActivationRecoveryResult> {
  if (preRead?.transactionAbsent && preRead.fenceOpen) {
    return { outcome: 'none' }
  }
  try {
    if (
      !(await readLoftdActivationTransaction(options)) &&
      !(await loftdActivationFenceExists(options))
    ) {
      return { outcome: 'none' }
    }
    return await withStaleLoftdActivationRecoveryLock(options, async (lock) => {
      const transaction = await readLoftdActivationTransaction(options)
      if (!transaction) {
        // Interrupted release can remove the journal before the fence; finishing release is enough.
        return { outcome: 'none' }
      }
      const result =
        transaction.operation === 'activate' && transaction.crossing
          ? await reconcileLoftdCrossing(options, transaction, transaction.crossing)
          : await reconcileLoftdTransaction(options, transaction)
      if (result.outcome !== 'recovered') {
        lock.retain()
      } else {
        clearLoftdActivationFailure(options)
      }
      return result
    })
  } catch (error) {
    if (error instanceof RemoteInstallLockBusyError) {
      // The fence may be the one this desktop's failed run left: its cause is the real error.
      const lastFailure = lastLoftdActivationFailure(options)
      const failed = lastFailure
        ? `The last activation from this desktop failed: ${lastFailure} `
        : ''
      return {
        outcome: 'pending',
        code: 'loftd_recovery_transaction_still_fresh',
        reason: `The activation fence is held by a run that may still be working. ${failed}Retry after the install lock recovery window.`
      }
    }
    return {
      outcome: 'refused',
      verdict: 'unverifiable',
      code: LOFTD_RECOVERY_UNVERIFIABLE_CODE,
      reason:
        `The interrupted activation could not be reconciled safely: ${errorMessage(error)} ` +
        'The host remains fenced.',
      ...(isLoftdLaunchFailure(error) ? { launchFailure: error } : {})
    }
  }
}

/**
 * The old install's record is retired once its server stopped, so it stands for `recordBefore` until
 * settled. Until the commit the 1.7.x data root is the live one: restore, relaunch and the candidate
 * all use it, whatever root this connect's layout names; a committed server serves the new root.
 */
async function reconcileLoftdCrossing(
  connectOptions: LoftdActivationRecoveryOptions,
  transaction: LoftdActivateTransaction,
  crossing: LoftdHostCrossingJournal
): Promise<LoftdActivationRecoveryResult> {
  const loftUserDataDir = crossing.loftUserDataDir ?? connectOptions.userDataDir
  const options = {
    ...connectOptions,
    userDataDir:
      crossing.legacyUserDataDir ??
      legacyServerDataRoot(connectOptions.userDataDir) ??
      connectOptions.userDataDir
  }
  const legacy = legacyLoftdHostView(options, crossing.legacyRemoteHome)
  let current = await readLoftdActivationRecord(options)
  if (isEmptyLoftdActivationRecord(current)) {
    const old = await readLegacyLoftdInstall(legacy)
    if (old.state === 'live') {
      current = old.record
    } else if (old.state === 'retired') {
      current = transaction.recordBefore
    } else {
      return {
        outcome: 'refused',
        verdict: 'unverifiable',
        code: 'loftd_recovery_host_crossing_lost',
        reason:
          'An interrupted move off the Agent Loft 1.7 install found its old record ' +
          `${old.state === 'absent' ? 'missing' : `unreadable (${old.reason})`}. The host remains fenced.`
      }
    }
  }
  const result = await reconcileLoftdTransaction(
    options,
    transaction,
    current,
    legacy,
    loftUserDataDir
  )
  if (result.outcome === 'recovered') {
    await settleLegacyLoftdInstall(
      legacy,
      crossing.legacyFenceToken,
      result.resolution === 'committed'
        ? { committed: true }
        : { committed: false, recordBefore: transaction.recordBefore }
    )
  }
  return result
}

/** Requires a held fence; unverifiable steps throw to preserve it. */
async function reconcileLoftdTransaction(
  options: LoftdActivationRecoveryOptions,
  transaction: LoftdActivationTransaction,
  currentRecord?: LoftdActivationRecord,
  incumbentHost: LoftdActivationRecoveryOptions = options,
  /** A move off 1.7.x: the data root a committed server serves from. */
  committedUserDataDir?: string
): Promise<LoftdActivationRecoveryResult> {
  const serveCommitted = async (version: string): Promise<ServeReadiness> => {
    const identity = await resolveLoftdSlotIdentity(options, version)
    return committedUserDataDir
      ? serveCommittedCrossing(
          options,
          identity,
          committedUserDataDir,
          transaction.operation === 'activate'
            ? loftdSnapshotPath(options, transaction.snapshot.dirName)
            : null
        )
      : ensureLoftdSlotServing(options, identity)
  }
  // Whatever the journal decides next, the child of the lost supervisor must not keep the profile.
  const candidateStop =
    transaction.operation === 'activate' && transaction.candidateProcess
      ? await options.stopForegroundCandidate?.(transaction.candidateProcess)
      : undefined
  const plan = planLoftdTransactionRecovery(
    transaction,
    currentRecord ?? (await readLoftdActivationRecord(options))
  )
  if (plan.action === 'refuse') {
    return { outcome: 'refused', verdict: 'unverifiable', code: plan.code, reason: plan.reason }
  }
  if (plan.action === 'undo' && transaction.operation === 'rollback' && transaction.stopRequest) {
    const stop = await recoverFencedLoftdStop(options, transaction.stopRequest)
    if (stop.state === 'unsettled') {
      return {
        outcome: 'refused',
        verdict: stop.verdict,
        code: 'loftd_recovery_rollback_stop_unsettled',
        reason: stop.reason
      }
    }
    // Recovery resumes the incumbent without applying the older snapshot.
    if (options.skipIncumbentLaunch) {
      return {
        outcome: 'recovered',
        resolution: 'restored-incumbent',
        activeVersion: transaction.incumbentVersion,
        readiness: null
      }
    }
    return reconcileLoftdDecommission(options, {
      action: 'keep-serving',
      version: transaction.incumbentVersion
    })
  }
  if (
    plan.action === 'confirm-decommissioned' ||
    plan.action === 'resume-stop' ||
    plan.action === 'keep-serving'
  ) {
    return reconcileLoftdDecommission(options, plan)
  }
  if (plan.action === 'stabilize-committed' || plan.action === 'finish-commit') {
    const activeVersion = plan.action === 'finish-commit' ? plan.record.active : plan.activeVersion
    if (!activeVersion) {
      throw new Error('The committed activation record has no active version.')
    }
    if (candidateStop && candidateStop !== 'exited') {
      // The undo path proves ownership when it quiesces; a committed slot must not be started on less.
      const owner = await dataRootOwnerAdmission(options, loftdSlotDir(options, activeVersion))
      if (owner.decision !== 'proceed') {
        return {
          outcome: 'refused',
          verdict: 'unverifiable',
          code: owner.code,
          reason:
            `The committed server ${activeVersion} was not started: its journaled process could ` +
            `not be confirmed stopped (${candidateStop}) and the profile still has an owner. ${owner.reason}`
        }
      }
    }
    if (plan.action === 'finish-commit') {
      await writeLoftdActivationRecord(options, plan.record)
    }
    return {
      outcome: 'recovered',
      resolution: 'committed',
      activeVersion,
      readiness: options.skipIncumbentLaunch ? null : await serveCommitted(activeVersion)
    }
  }
  let launchFailure: Error | undefined
  if (
    !options.skipIncumbentLaunch &&
    transaction.operation === 'activate' &&
    plan.launchedVersion
  ) {
    const readiness = await resumeInterruptedLoftdCandidate(options, transaction, incumbentHost)
    if (readiness && 'outcome' in readiness) {
      return readiness
    }
    if (readiness && 'launchFailure' in readiness) {
      launchFailure = readiness.launchFailure
    } else if (readiness) {
      return {
        outcome: 'recovered',
        resolution: 'committed',
        activeVersion: transaction.candidateVersion,
        // The candidate was verified on the 1.7.x root; committed, it moves to the new one.
        readiness: committedUserDataDir
          ? await serveCommitted(transaction.candidateVersion)
          : readiness
      }
    }
  }
  const fallbackIncumbent = await options.fallbackIncumbent?.(transaction.recordBefore)
  const recovery = await recoverLoftdIncumbent(options, {
    transactionStartedAt: transaction.startedAt,
    launchedVersion: plan.launchedVersion,
    incumbent:
      fallbackIncumbent ??
      (plan.activeVersion
        ? await resolveLoftdSlotIdentity(incumbentHost, plan.activeVersion)
        : null),
    restoreState: plan.restoreState,
    launchedFromState: plan.launchedFromState,
    candidateProcess:
      transaction.operation === 'activate' ? transaction.candidateProcess : undefined
  })
  return recovery.outcome === 'refused'
    ? { ...recovery, ...(launchFailure ? { launchFailure } : {}) }
    : {
        outcome: 'recovered',
        resolution: 'restored-incumbent',
        activeVersion: fallbackIncumbent ? null : plan.activeVersion,
        readiness: recovery.readiness
      }
}
