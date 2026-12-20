import { loftdRemoteBaseDir } from '../install/loftd-remote-windows-node'
import { randomUUID } from 'node:crypto'
import type { LoftdRollbackOptions, LoftdRollbackResult } from '../install/loftd-remote-rollback'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { withRolledBackVersion } from '../activation/loftd-activation-record'
import { writeLoftdActivationRecord } from '../activation/loftd-activation-record-store'
import { launchAndJudgeLoftdSlot } from '../activation/loftd-candidate-launch-verdict'
import { assessLoftdRollback } from './loftd-rollback-safety'
import { ORCAD_LOG_FILENAME } from '../install/loftd-remote-host-support'
import {
  captureLoftdStateSnapshotCommand,
  loftdRollbackRescueDirName,
  parseLoftdSnapshotCapture,
  parseLoftdSnapshotPresence,
  parseLoftdSnapshotRestore,
  probeLoftdStateSnapshotCommand,
  restoreLoftdStateSnapshotCommand
} from '../host-state/loftd-state-snapshot'
import {
  newestStateMtimeCommand,
  parseNewestStateMtimeSeconds
} from '../host-state/loftd-state-newest-mtime'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import type { LoftdActivationLockControl } from '../activation/loftd-activation-lock'
import {
  rollbackStartingState,
  type LoftdRollbackTransaction
} from '../activation/loftd-activation-transaction'
import {
  createLoftdRollbackTransaction,
  withLoftdRollbackPhase,
  withLoftdRollbackRescue
} from '../activation/loftd-activation-transaction-transitions'
import { writeLoftdActivationTransaction } from '../activation/loftd-activation-transaction-store'
import {
  ROLLBACK_STALE_COUNT,
  rollbackLiveChatRefusal,
  rollbackRecountRefusal
} from './loftd-rollback-admission'
import { createLoftdManagedStopRequest } from './loftd-managed-remote-stop'
import { runFencedStop } from '../activation/loftd-fenced-stop'
import { execLoftdRemoteOr, withoutAbortSignal } from '../install/loftd-remote-runtime-control'
import { execLoftdStateMutationOr } from '../host-state/loftd-state-mutation-exec'
import {
  loftdSlotDir,
  resolveLoftdSlotIdentity,
  type LoftdSlotIdentity
} from '../activation/loftd-recovery-slot'
import { loftdSnapshotPath } from '../activation/loftd-incumbent-recovery'
import {
  putTransactionIncumbentBack,
  restoreAfterRejectedCandidate
} from '../activation/loftd-transaction-incumbent'
import {
  readLoftdRollbackBarrierTarget,
  rollbackBarrierRefusal,
  stopIncumbentBehindTerminalBarrier
} from './loftd-rollback-terminal-barrier'
import { withLoftdLogTail } from '../install/loftd-remote-log-tail'
import { errorMessage } from '../../../shared/errors/error-message'

async function stateWritesSinceActivation(options: LoftdRollbackOptions): Promise<boolean | null> {
  const activatedAtSeconds = Math.floor(Date.parse(options.record.activatedAt ?? '') / 1000)
  if (!Number.isFinite(activatedAtSeconds)) {
    return null
  }
  const newest = parseNewestStateMtimeSeconds(
    await execLoftdRemoteOr(
      options,
      newestStateMtimeCommand(
        options.host,
        options.userDataDir,
        loftdRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  return newest === null ? null : newest >= activatedAtSeconds
}

export async function rollbackLoftdLocked(
  options: LoftdRollbackOptions,
  lock: LoftdActivationLockControl
): Promise<LoftdRollbackResult> {
  const liveChats = rollbackLiveChatRefusal(options.census)
  if (liveChats) {
    return liveChats
  }
  const now = options.now ?? ((): Date => new Date())
  const snapshot = options.record.snapshot
  const presence = snapshot
    ? parseLoftdSnapshotPresence(
        await execLoftdRemoteOr(
          options,
          probeLoftdStateSnapshotCommand(
            options.host,
            loftdSnapshotPath(options, snapshot.dirName),
            loftdRemoteBaseDir(options.host, options.remoteHome)
          )
        )
      )
    : 'absent'
  const safety = assessLoftdRollback({
    record: options.record,
    snapshotPresent: presence === 'unverifiable' ? null : presence === 'present',
    census: options.census,
    targetDaemonProtocol: options.targetDaemonProtocol,
    stateWritesSinceActivation: await stateWritesSinceActivation(options)
  })
  if (safety.safety === 'unsafe') {
    return { outcome: 'refused', code: safety.code, reason: safety.reason }
  }
  if (!snapshot || !options.record.active) {
    return {
      outcome: 'refused',
      code: 'orcad_rollback_no_active',
      reason: 'No orcad version is active on this host, so there is nothing to roll back from.'
    }
  }
  let incumbent: LoftdSlotIdentity
  try {
    incumbent = await resolveLoftdSlotIdentity(options, options.record.active)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return {
      outcome: 'refused',
      code: 'orcad_rollback_active_identity_unverifiable',
      reason: `The active orcad identity could not be verified: ${errorMessage(error)} Nothing was changed.`
    }
  }

  const barrierTarget = await readLoftdRollbackBarrierTarget(options, incumbent.version)
  if (barrierTarget.state === 'refused') {
    return { outcome: 'refused', code: barrierTarget.code, reason: barrierTarget.reason }
  }
  const startedAt = now()
  let transaction: LoftdRollbackTransaction = createLoftdRollbackTransaction({
    transactionId: randomUUID(),
    incumbentVersion: incumbent.version,
    targetVersion: safety.target,
    recordBefore: options.record,
    recordAfter: withRolledBackVersion(options.record, startedAt),
    rescueDirName: loftdRollbackRescueDirName(incumbent.version, startedAt.getTime()),
    now: startedAt
  })
  const fenced = await runFencedStop({
    admissionFenceId: barrierTarget.fencedManagedStop ? transaction.transactionId : undefined,
    recountCensus: options.recountCensus,
    releaseIncumbentAdmission: options.releaseIncumbentAdmission,
    now: () => now().getTime(),
    refuse: (census) => rollbackRecountRefusal(census, barrierTarget.fencedManagedStop),
    prepare: (deadline) => {
      if (deadline !== undefined) {
        lock.retainOnError()
        transaction = {
          ...transaction,
          stopRequest: createLoftdManagedStopRequest(
            barrierTarget.context,
            transaction.transactionId,
            deadline
          )
        }
      }
      return writeLoftdActivationTransaction(options, transaction)
    },
    stale: () => ROLLBACK_STALE_COUNT,
    stop: (stillFenced) => {
      lock.retainOnError()
      // Cancellation after mutation could strand a stopped host; finish or recover instead.
      options = withoutAbortSignal(options)
      // Pre-lock census can go stale; the fenced stop supplies the terminal-safety proof.
      return stopIncumbentBehindTerminalBarrier(
        options,
        transaction.stopRequest ??
          createLoftdManagedStopRequest(barrierTarget.context, transaction.transactionId),
        stillFenced
      )
    },
    // Withdrawn stops leave the incumbent serving and needing admission reopened.
    stopMayHaveBeenSent: (barrier) => barrier.state !== 'withdrawn'
  })
  if ('refused' in fenced) {
    return fenced.refused
  }
  const blocked = rollbackBarrierRefusal(fenced.stopped)
  if (blocked) {
    if (blocked.retainFence) {
      lock.retain()
    }
    const recovered = blocked.restartIncumbent
      ? ` ${await putIncumbentBack(options, lock, transaction, incumbent)}`
      : ''
    return { outcome: blocked.outcome, code: blocked.code, reason: blocked.reason + recovered }
  }
  transaction = withLoftdRollbackPhase(transaction, 'incumbent-stopped', now())
  await writeLoftdActivationTransaction(options, transaction)

  const rescue = parseLoftdSnapshotCapture(
    await execLoftdStateMutationOr(
      options,
      captureLoftdStateSnapshotCommand(
        options.host,
        options.userDataDir,
        loftdSnapshotPath(options, transaction.rescue.dirName),
        loftdRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  if (rescue === 'failed') {
    const recovered = await putIncumbentBack(options, lock, transaction, incumbent)
    return {
      outcome: 'failed',
      code: 'orcad_rollback_rescue_snapshot_failed',
      reason:
        'The current state could not be preserved in a rescue snapshot, so the data root was ' +
        `not replaced. ${recovered}`
    }
  }
  transaction = withLoftdRollbackRescue(transaction, rescue, now())
  await writeLoftdActivationTransaction(options, transaction)

  // Restore before launching: older builds must never load newer state.
  const restored = parseLoftdSnapshotRestore(
    await execLoftdStateMutationOr(
      options,
      restoreLoftdStateSnapshotCommand(
        options.host,
        options.userDataDir,
        loftdSnapshotPath(options, snapshot.dirName),
        loftdRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  if (restored !== 'restored') {
    const recovered = await putIncumbentBack(options, lock, transaction, incumbent)
    return {
      outcome: 'failed',
      code: 'orcad_rollback_restore_failed',
      reason: `The pre-activation snapshot could not be restored (${restored}). ${recovered}`
    }
  }
  transaction = withLoftdRollbackPhase(transaction, 'rollback-state-restored', now())
  await writeLoftdActivationTransaction(options, transaction)

  const targetDir = loftdSlotDir(options, safety.target)
  const { verdict, launchError } = await launchAndJudgeLoftdSlot(options, {
    remoteInstallDir: targetDir,
    fullVersion: safety.target,
    buildHash: options.targetBuildHash
  })
  if (verdict.decision === 'reject') {
    const reason =
      launchError === undefined
        ? verdict.reason
        : `It failed while starting: ${errorMessage(launchError)}`
    const recovered = await restoreAfterRejectedCandidate(options, lock, {
      launchedDir: targetDir,
      launchedVersion: safety.target,
      transactionStartedAt: transaction.startedAt,
      incumbent,
      restoreState: rescueVerdict(transaction),
      launchedFromState: rollbackStartingState(transaction)
    })
    return {
      outcome: 'failed',
      code: launchError === undefined ? verdict.code : 'orcad_rollback_target_launch_failed',
      reason: await withLoftdLogTail(
        options,
        targetDir,
        `The rollback target ${safety.target} did not come up healthy: ${reason} ${recovered} ` +
          `Its stderr is at ${joinRemotePath(options.host, targetDir, ORCAD_LOG_FILENAME)}.`
      )
    }
  }

  // Until target readiness is proven, active must still identify the recoverable incumbent.
  transaction = withLoftdRollbackPhase(transaction, 'target-ready', now())
  await writeLoftdActivationTransaction(options, transaction)
  await writeLoftdActivationRecord(options, transaction.recordAfter)
  return {
    outcome: 'rolled-back',
    target: safety.target,
    discarded: safety.safety === 'lossy' ? safety.discards : [],
    verdict
  }
}

type RestoreState = Parameters<typeof putTransactionIncumbentBack>[2]['restoreState']

function rescueVerdict(transaction: LoftdRollbackTransaction): RestoreState {
  return transaction.rescue.state === 'pending' ? null : transaction.rescue
}

async function putIncumbentBack(
  options: LoftdRollbackOptions,
  lock: LoftdActivationLockControl,
  transaction: LoftdRollbackTransaction,
  incumbent: LoftdSlotIdentity
): Promise<string> {
  const failure = await putTransactionIncumbentBack(options, lock, {
    transactionStartedAt: transaction.startedAt,
    launchedVersion: null,
    incumbent,
    restoreState: rescueVerdict(transaction)
  })
  return failure ?? `orcad ${incumbent.version} was restored and is serving again.`
}
