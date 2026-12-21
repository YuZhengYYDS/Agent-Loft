/** Restore changed state only after proven slot exit and operator consent: a launched RPC server may have created terminals the stopped host cannot census, making the snapshot stale. Use the same rule for failure and crash recovery. */
import { execLoftdStateMutation } from '../host-state/loftd-state-mutation-exec'
import { loftdRemoteBaseDir } from '../install/loftd-remote-windows-node'
import type { ServeReadiness } from '../../server/serve-readiness'
import { loftdHostLayoutNames } from '../install/loftd-host-layout'
import type { LoftdActivationRecord } from './loftd-activation-record'
import type { LoftdSnapshotVerdict } from './loftd-activation-transaction'
import type {
  LoftdCandidateProcess,
  LoftdCandidateStop
} from './loftd-foreground-candidate-process'
import {
  clearLoftdStateSnapshotMembersCommand,
  compareLoftdStateSnapshotCommand,
  loftdSnapshotIsUnchanged,
  parseLoftdSnapshotRestore,
  restoreLoftdStateSnapshotCommand
} from '../host-state/loftd-state-snapshot'
import { execLoftdRemote } from '../install/loftd-remote-runtime-control'
import {
  dataRootOwnerAdmission,
  ensureLoftdSlotServing,
  launchLoftdSlot,
  loftdSlotDir,
  quiesceInterruptedLoftdSlot,
  type LoftdSlotIdentity,
  type LoftdSlotOptions
} from './loftd-recovery-slot'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { LOFTD_RECOVERY_CHANGED_STATE_CODE } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'

export type LoftdIncumbentRecoveryOptions = LoftdSlotOptions & {
  /** The operator accepted restoring the snapshot over state a launched build changed. */
  acceptChangedState?: boolean
  /** A foreground supervisor starts the recovered slot itself. */
  skipIncumbentLaunch?: boolean
  /** The base tarball a standalone cutover started from (including a newer manual base over an older record); resolved only when an undo needs it. */
  fallbackIncumbent?: (recordBefore: LoftdActivationRecord) => Promise<LoftdSlotIdentity | null>
  /** Stops the journaled foreground candidate, and only that process, before a transaction is reconciled. */
  stopForegroundCandidate?: (candidate: LoftdCandidateProcess) => Promise<LoftdCandidateStop>
  /** True only while that journaled foreground candidate is the last owner the state had: nothing but its start can have changed it. */
  changedOnlyByCandidate?: (candidate: LoftdCandidateProcess) => Promise<boolean>
  /** Excludes every other reader and writer of the state while it is checked and replaced. */
  holdExclusiveState?: <T>(run: () => Promise<T>) => Promise<T>
}

type LoftdIncumbentRecovery =
  | { outcome: 'restored'; readiness: ServeReadiness | null }
  | { outcome: 'refused'; verdict: 'live' | 'unverifiable'; code: string; reason: string }

export function loftdSnapshotPath(options: LoftdSlotOptions, dirName: string): string {
  return joinRemotePath(
    options.host,
    loftdRemoteBaseDir(options.host, options.remoteHome, options.hostLayout),
    loftdHostLayoutNames(options.hostLayout).stateSnapshots,
    dirName
  )
}

/** Unverifiable steps throw so the caller retains the fence. */
export async function recoverLoftdIncumbent(
  options: LoftdIncumbentRecoveryOptions,
  input: {
    transactionStartedAt: string
    launchedVersion: string | null
    incumbent: LoftdSlotIdentity | null
    restoreState: LoftdSnapshotVerdict | null
    /** Rollback may restore a different snapshot from the launched slot's starting state. */
    launchedFromState?: LoftdSnapshotVerdict | null
    /** This run itself proved both slots exited, so no fresh liveness probe is needed. */
    slotsProvenExited?: boolean
    candidateProcess?: LoftdCandidateProcess
  }
): Promise<LoftdIncumbentRecovery> {
  // With no state to check or replace there is nothing to exclude anyone from.
  const hold = (input.restoreState && options.holdExclusiveState) || ((run) => run())
  // The ownership probe and the replacement share one hold, so no owner can arrive between them.
  const refusal = await hold(async () => {
    const quiescence =
      input.slotsProvenExited || !input.restoreState
        ? 'exited'
        : await quiesceInterruptedLoftdSlot(options, input.launchedVersion, input.incumbent)
    // With no incumbent there is no older reader to protect, except 1.7.x itself on its own root.
    const ownerProbeDir =
      input.incumbent?.remoteDir ??
      (input.restoreState?.scope === 'data-root' && input.launchedVersion
        ? loftdSlotDir(options, input.launchedVersion)
        : null)
    const reader = input.incumbent || input.restoreState?.scope === 'data-root'
    if (quiescence === 'exited' && input.restoreState && reader) {
      // Slot PID files say nothing about a foreground server, so the profile's own owner records must be clear.
      const owner =
        options.holdExclusiveState && ownerProbeDir
          ? await dataRootOwnerAdmission(options, ownerProbeDir)
          : null
      if (owner && owner.decision !== 'proceed') {
        return {
          outcome: 'refused',
          verdict: 'live',
          code: owner.code,
          reason: owner.reason
        } as const
      }
      const decision = input.launchedVersion
        ? await decideChangedStateRestore(
            options,
            input.launchedFromState ?? input.restoreState,
            input.candidateProcess
          )
        : 'restore'
      if (decision !== 'restore' && decision !== 'unchanged') {
        return decision
      }
      // A launched slot that left its starting state untouched still sits on a root to replace.
      if (decision === 'restore' || input.launchedFromState) {
        await restoreState(options, input.restoreState)
      }
    }
    return null
  })
  if (refusal) {
    return refusal
  }
  if (!input.incumbent || options.skipIncumbentLaunch) {
    return { outcome: 'restored', readiness: null }
  }
  return {
    outcome: 'restored',
    readiness: input.slotsProvenExited
      ? await launchLoftdSlot(options, input.incumbent)
      : await ensureLoftdSlotServing(options, input.incumbent)
  }
}

async function decideChangedStateRestore(
  options: LoftdIncumbentRecoveryOptions,
  state: LoftdSnapshotVerdict,
  candidate: LoftdCandidateProcess | undefined
): Promise<'unchanged' | 'restore' | Extract<LoftdIncumbentRecovery, { outcome: 'refused' }>> {
  // A move off 1.7.x verifies the candidate on the 1.7.x root: nothing it wrote there may stay.
  if (state.scope === 'data-root') {
    return 'restore'
  }
  if (state.state === 'captured') {
    const snapshotDir = loftdSnapshotPath(options, state.dirName)
    // A lost read-only comparison can conservatively mean changed.
    const comparison = await execLoftdRemote(
      options,
      compareLoftdStateSnapshotCommand(
        options.host,
        options.userDataDir,
        snapshotDir,
        loftdRemoteBaseDir(options.host, options.remoteHome, options.hostLayout)
      )
    ).catch(() => '')
    if (loftdSnapshotIsUnchanged(comparison)) {
      return 'unchanged'
    }
  }
  // An uncommitted foreground candidate served nobody, so what it alone wrote needs no consent to discard.
  if (
    options.acceptChangedState ||
    (candidate && (await options.changedOnlyByCandidate?.(candidate)))
  ) {
    return 'restore'
  }
  const retained =
    state.state === 'captured' ? ` at ${loftdSnapshotPath(options, state.dirName)}` : ''
  return {
    outcome: 'refused',
    verdict: 'unverifiable',
    code: LOFTD_RECOVERY_CHANGED_STATE_CODE,
    reason:
      'The launched build is stopped, but it changed profile state (or the change could not be ' +
      'checked), so the previous build was not restarted against it and this host serves ' +
      'nothing. Recover to restore the prelaunch snapshot' +
      `${retained} and restart the previous build; terminals the launched build started keep ` +
      'running but drop out of the restored state.'
  }
}

async function restoreState(options: LoftdSlotOptions, state: LoftdSnapshotVerdict): Promise<void> {
  if (state.state === 'pending') {
    throw new Error('The interrupted transaction has no durable snapshot verdict.')
  }
  const command =
    state.state === 'captured'
      ? restoreLoftdStateSnapshotCommand(
          options.host,
          options.userDataDir,
          loftdSnapshotPath(options, state.dirName),
          loftdRemoteBaseDir(options.host, options.remoteHome, options.hostLayout),
          state.scope ?? 'members'
        )
      : clearLoftdStateSnapshotMembersCommand(
          options.host,
          options.userDataDir,
          loftdRemoteBaseDir(options.host, options.remoteHome, options.hostLayout),
          state.scope ?? 'members'
        )
  const restored = parseLoftdSnapshotRestore(await execLoftdStateMutation(options, command))
  if (restored !== 'restored') {
    throw new Error(`The prelaunch state could not be restored (${restored}).`)
  }
}
