/** Journal durably before mutation so interrupted deploys can finish or recover. Release the fence only once the host is provably settled on one slot. */
import { loftdRemoteBaseDir } from '../install/loftd-remote-windows-node'
import { randomUUID } from 'node:crypto'
import type { LoftdDeployOptions, LoftdDeployResult } from '../install/loftd-remote-deploy'
import { emptyLoftdActivationRecord, withActivatedVersion } from './loftd-activation-record'
import { writeLoftdActivationRecord } from './loftd-activation-record-store'
import { launchAndJudgeLoftdSlot } from './loftd-candidate-launch-verdict'
import { recountLostInProcessCount } from './loftd-update-plan'
import {
  asksCandidateForLiveDaemons,
  awaitsCandidateDaemonProbe,
  censusForLockedRecord,
  countedLockedRecord,
  loftdUpdatePlanner,
  type LoftdUpdatePlan
} from './loftd-activation-census'
import { runFencedStop } from './loftd-fenced-stop'
import { ORCAD_LOG_FILENAME } from '../install/loftd-remote-host-support'
import {
  LOFTD_SNAPSHOT_SPACE_INSUFFICIENT_CODE,
  loftdSnapshotRoomRefusal
} from '../host-state/loftd-snapshot-room'
import { loftdSnapshotDirName } from '../host-state/loftd-state-snapshot'
import { captureLoftdActivationSnapshot } from './loftd-activation-snapshot-capture'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { computeLocalLoftdBuildHash } from '../install/loftd-local-build-hash'
import { preflightLoftdCandidate } from './loftd-candidate-preflight'
import type { LoftdActivationLockControl } from './loftd-activation-lock'
import type { LoftdActivateTransaction } from './loftd-activation-transaction'
import {
  createLoftdActivationTransaction,
  withLoftdActivationCandidateReady,
  withLoftdActivationIncumbentStopped,
  withLoftdActivationSnapshot
} from './loftd-activation-transaction-transitions'
import { writeLoftdActivationTransaction } from './loftd-activation-transaction-store'
import { execLoftdRemoteOr, withoutAbortSignal } from '../install/loftd-remote-runtime-control'
import {
  initialLoftdActivationAdmissionCommand,
  parseInitialLoftdActivationAdmission
} from './loftd-initial-activation-admission'
import { loftdSlotDir, type LoftdSlotIdentity } from './loftd-recovery-slot'
import {
  resolveTransactionIncumbent,
  restartAfterSnapshotFailure,
  restoreAfterRejectedCandidate,
  stopTransactionIncumbent
} from './loftd-transaction-incumbent'
import { withLoftdLogTail } from '../install/loftd-remote-log-tail'
import { loftdCandidateLaunchFailureCode } from '../../loftd/diagnostics/loftd-host-unavailable'
import { errorMessage } from '../../../shared/errors/error-message'
import {
  legacyLoftdHostView,
  crossingJournal,
  locateCrossingActivationRecord,
  restoreLegacyLoftdRecord,
  retireLegacyLoftdRecord,
  type LoftdActivationCrossing
} from './loftd-host-crossing'

type Outcome = Extract<LoftdDeployResult, { outcome: 'installed-not-activated' }>

export const LOFTD_ACTIVATION_POLICY_REFUSED_CODE = 'loftd_activation_policy_refused'
import { crossingPlanner, serveCrossedSlotFromLoftDataRoot } from './loftd-crossing-data-root'
import { unmovableCrossingRefusal } from './loftd-crossing-move-check'

const LOFTD_HOST_CROSSING_UNSETTLED_CODE = 'loftd_host_crossing_unsettled'

export async function activateInstalledLoftd(
  options: LoftdDeployOptions & { localLoftdDir: string },
  fullVersion: string,
  remoteDir: string,
  lock: LoftdActivationLockControl,
  crossingInput?: LoftdActivationCrossing
): Promise<LoftdDeployResult> {
  const now = options.now ?? ((): Date => new Date())
  const notActivated = (
    code: string,
    reason: string,
    extra: { startCheckFailed?: true; forceable?: true } = {}
  ): Outcome => ({ outcome: 'installed-not-activated', fullVersion, code, reason, ...extra })
  const deferred = (defer: Extract<LoftdUpdatePlan, { action: 'defer' }>): Outcome =>
    notActivated(defer.code, defer.reason, defer.forceable ? { forceable: true } : {})
  const located = await locateCrossingActivationRecord(options, crossingInput)
  if ('refusal' in located) {
    return notActivated(LOFTD_HOST_CROSSING_UNSETTLED_CODE, located.refusal)
  }
  const { record, crossing } = located
  const legacy = crossing ? legacyLoftdHostView(options, crossing.legacyRemoteHome) : null
  const planFor = crossingPlanner(
    loftdUpdatePlanner(record, fullVersion, options.force),
    crossing !== null
  )
  const census = censusForLockedRecord(options, record)
  let plan = planFor(census)
  if (plan.action === 'noop') {
    return { outcome: 'already-active', fullVersion }
  }
  const refusal = options.admitRecord?.(record, fullVersion)
  if (refusal) {
    return notActivated(LOFTD_ACTIVATION_POLICY_REFUSED_CODE, refusal)
  }
  // Read the candidate's identity before any stop: a bundle without the Node launcher
  // (e.g. a standalone Bun build) must refuse here, while the incumbent still serves.
  let candidateBuildHash: string
  try {
    candidateBuildHash = computeLocalLoftdBuildHash(options.localLoftdDir)
  } catch (error) {
    return notActivated(
      'loftd_candidate_identity_unreadable',
      `The ${fullVersion} bundle at ${options.localLoftdDir} has no readable launcher to prove ` +
        `which build a launch serves: ${errorMessage(error)} Nothing was stopped.`,
      { startCheckFailed: true }
    )
  }
  const asksCandidate = asksCandidateForLiveDaemons(census, options.force)
  if (plan.action === 'defer' && !awaitsCandidateDaemonProbe(census, plan, asksCandidate)) {
    return deferred(plan)
  }
  const preflight = await preflightLoftdCandidate(
    { ...options, remoteInstallDir: remoteDir, fullVersion },
    asksCandidate
  )
  if ('failure' in preflight) {
    return notActivated(preflight.code, preflight.failure, { startCheckFailed: true })
  }
  const { hostDaemonProtocols } = preflight
  plan = planFor(census, hostDaemonProtocols)
  if (plan.action === 'defer') {
    return deferred(plan)
  }
  const incumbentDir = record.active && loftdSlotDir(legacy ?? options, record.active)
  const unmovable = crossing && (await unmovableCrossingRefusal(options, crossing, incumbentDir))
  if (unmovable) {
    return notActivated(unmovable.code, unmovable.reason)
  }

  // Proven not running and unstartable (#52171): it is never relaunched here, so its hash is not needed.
  let leaveStopped = census.incumbentStopped === true
  let incumbent: LoftdSlotIdentity | null = null
  if (record.active) {
    const resolved = await resolveTransactionIncumbent(
      legacy ?? options,
      record.active,
      leaveStopped
    )
    if ('unverified' in resolved) {
      return notActivated(
        'loftd_incumbent_identity_unverifiable',
        `The active orcad ${record.active} build identity could not be verified before ` +
          `stopping it: ${resolved.unverified} Nothing was stopped.`
      )
    }
    incumbent = resolved
  } else {
    const admission = parseInitialLoftdActivationAdmission(
      await execLoftdRemoteOr(
        options,
        initialLoftdActivationAdmissionCommand(
          options.host,
          options.userDataDir,
          remoteDir,
          options.nodePath
        )
      )
    )
    if (admission.decision === 'defer') {
      return notActivated(admission.code, admission.reason)
    }
  }

  // Scan snapshot room before recount so slow scans cannot outdate stop admission.
  const scope = crossing ? 'data-root' : 'members'
  const roomless = await loftdSnapshotRoomRefusal(options, record, fullVersion, scope)
  if (roomless) {
    return notActivated(LOFTD_SNAPSHOT_SPACE_INSUFFICIENT_CODE, roomless)
  }

  const startedAt = now()
  let transaction: LoftdActivateTransaction = createLoftdActivationTransaction({
    transactionId: randomUUID(),
    candidateVersion: fullVersion,
    appVersion: options.appVersion,
    recordBefore: record,
    snapshotDirName: loftdSnapshotDirName(fullVersion, startedAt.getTime()),
    now: startedAt,
    ...(crossing ? { crossing: crossingJournal(crossing, options.userDataDir) } : {})
  })
  const beginMutating = (): void => {
    lock.retainOnError()
    // After mutation starts, cancellation would strand a stopped host; finish or roll back.
    options = withoutAbortSignal(options)
  }
  if (incumbent) {
    // Recount immediately before stop; the initial census may predate a long upload.
    const fenced = await runFencedStop({
      recountCensus: () =>
        countedLockedRecord(options, record)
          ? options.recountCensus()
          : Promise.reject(new Error('not the incumbent this update counted')),
      releaseIncumbentAdmission: options.releaseIncumbentAdmission,
      now: () => now().getTime(),
      refuse: (recounted) => {
        const plan =
          recountLostInProcessCount(census, recounted) ?? planFor(recounted, hostDaemonProtocols)
        return plan.action === 'defer' ? deferred(plan) : null
      },
      prepare: () => writeLoftdActivationTransaction(options, transaction),
      stale: () =>
        notActivated(
          'loftd_update_terminal_census_unavailable',
          'The terminal count went stale before the current server could be stopped, so nothing ' +
            'was stopped. Agent Loft will try the update again.'
        ),
      stop: () => {
        beginMutating()
        // A stop that signalled a live process proves the incumbent was serving after all.
        return stopTransactionIncumbent(
          options,
          incumbent,
          lock,
          () => {
            leaveStopped = false
          },
          remoteDir
        )
      },
      stopMayHaveBeenSent: (unstopped) => unstopped === null || unstopped.stopMayBeUnderway
    })
    if ('refused' in fenced) {
      return fenced.refused
    }
    if (fenced.stopped) {
      return notActivated(
        'loftd_outgoing_stop_incomplete',
        `${fenced.stopped.reason} No snapshot was taken and the candidate was not started. Agent Loft ` +
          'requires matching runtime readiness before signaling an incumbent and confirmed exit ' +
          'before snapshotting.'
      )
    }
  } else {
    await writeLoftdActivationTransaction(options, transaction)
    beginMutating()
  }
  transaction = withLoftdActivationIncumbentStopped(transaction, now())
  await writeLoftdActivationTransaction(options, transaction)
  if (legacy) {
    await retireLegacyLoftdRecord(legacy)
  }
  // A crossing that settled back on the old install must leave it readable to 1.7.x again.
  const restoreLegacy = async (): Promise<void> => {
    if (legacy && crossing && !crossing.retained()) {
      await restoreLegacyLoftdRecord(legacy, record)
    }
  }

  const captured = await captureLoftdActivationSnapshot(options, transaction, record)
  if (captured.state === 'failed') {
    const { reason } = captured
    const restarted = incumbent
      ? ` The incumbent was stopped before snapshotting; ${await restartAfterSnapshotFailure(options, incumbent, lock, leaveStopped)}`
      : ''
    await restoreLegacy()
    throw new Error(
      `Could not snapshot ${options.userDataDir} before activating ${fullVersion}` +
        `${reason ? `: ${reason}` : ''}. Agent Loft's persisted state carries no schema version, so ` +
        'without a snapshot a rollback has no way back. Refusing to activate. Fix what stops ' +
        `the copy (often a full disk or quota on ${loftdRemoteBaseDir(options.host, options.remoteHome)}), ` +
        `then reconnect.${restarted}`
    )
  }
  const { snapshot } = captured
  transaction = withLoftdActivationSnapshot(transaction, captured.state, now())
  await writeLoftdActivationTransaction(options, transaction)

  const { verdict, launchError } = await launchAndJudgeLoftdSlot(options, {
    remoteInstallDir: remoteDir,
    fullVersion,
    buildHash: candidateBuildHash
  })
  if (verdict.decision === 'reject') {
    const [code, reason] =
      launchError === undefined
        ? [verdict.code, verdict.reason]
        : [
            loftdCandidateLaunchFailureCode(launchError),
            `The candidate failed while starting: ${errorMessage(launchError)}`
          ]
    const restored = await restoreAfterRejectedCandidate(options, lock, {
      launchedDir: loftdSlotDir(options, transaction.candidateVersion),
      launchedVersion: transaction.candidateVersion,
      transactionStartedAt: transaction.startedAt,
      incumbent,
      restoreState: transaction.snapshot,
      leaveIncumbentStopped: leaveStopped
    })
    await restoreLegacy()
    const logged =
      `${reason} Candidate stderr is at ` +
      `${joinRemotePath(options.host, remoteDir, ORCAD_LOG_FILENAME)}. ${restored}`
    return notActivated(code, await withLoftdLogTail(options, remoteDir, logged), {
      startCheckFailed: true
    })
  }

  // 1.8.0 keeps no rollback target on the old install: its data root is moved next.
  const recordAfter = withActivatedVersion(
    crossing ? emptyLoftdActivationRecord() : record,
    fullVersion,
    crossing ? null : snapshot,
    now(),
    options.appVersion
  )
  transaction = withLoftdActivationCandidateReady(transaction, recordAfter, now())
  await writeLoftdActivationTransaction(options, transaction)
  await writeLoftdActivationRecord(options, recordAfter)
  const identity = { version: fullVersion, remoteDir, buildHash: candidateBuildHash }
  await serveCrossedSlotFromLoftDataRoot(options, identity, crossingInput, transaction.snapshot)
  return { outcome: 'installed-and-activated', fullVersion, verdict }
}
