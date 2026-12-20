// Lost stop answers are unverifiable; only confirmed exit or cancellation releases the fence.
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import {
  cancelRemoteLoftdManagedStop,
  completeRemoteLoftdManagedStop,
  LoftdManagedStopDispatchExpiredError
} from './loftd-managed-remote-stop'
import type { LoftdSlotOptions } from '../activation/loftd-recovery-slot'
import type {
  LoftdDaemonRetirementVerdict,
  LoftdManagedStopRequest
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'
import { errorMessage } from '../../../shared/errors/error-message'

type LoftdDecommissionStopSettlement =
  | { state: 'exited'; retirement: LoftdDaemonRetirementVerdict }
  /** Confirmed cancellation leaves the incumbent serving. */
  | { state: 'withdrawn'; verdict: 'live' | 'unverifiable'; reason: string }
  /** Stop underway or unconfirmed; retain the fence. */
  | { state: 'unsettled'; verdict: 'live' | 'unverifiable'; reason: string }

export async function settleLoftdDecommissionStop(
  options: LoftdSlotOptions,
  request: LoftdManagedStopRequest,
  stillFenced?: () => boolean
): Promise<LoftdDecommissionStopSettlement> {
  let verdict: 'live' | 'unverifiable'
  let reason: string
  try {
    const completion = await completeRemoteLoftdManagedStop(options, request, stillFenced)
    if (completion.verdict === 'exited') {
      // A completion without a recorded outcome proves exit but not retirement.
      return { state: 'exited', retirement: completion.retirement ?? 'unverifiable' }
    }
    verdict = completion.verdict
    reason = `orcad ${request.version} did not exit (${completion.verdict}).`
  } catch (error) {
    if (error instanceof LoftdManagedStopDispatchExpiredError) {
      return { state: 'withdrawn', verdict: 'unverifiable', reason: error.message }
    }
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    verdict = 'unverifiable'
    reason = `The host gave no verifiable stop verdict: ${errorMessage(error)}`
  }
  try {
    const cancellation = await cancelRemoteLoftdManagedStop(options, request)
    if (cancellation.outcome === 'canceled') {
      return {
        state: 'withdrawn',
        verdict,
        reason: `${reason} The stop request was withdrawn; orcad keeps serving.`
      }
    }
    return {
      state: 'unsettled',
      verdict: 'live',
      reason: `${reason} orcad already acted on the request and is still stopping.`
    }
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return {
      state: 'unsettled',
      verdict: 'unverifiable',
      reason: `${reason} Withdrawing the request gave no verifiable answer: ${errorMessage(error)}`
    }
  }
}

/** Completion can publish. Recovery first arbitrates with the listener over an unclaimed intent. */
export async function recoverFencedLoftdStop(
  options: LoftdSlotOptions,
  request: LoftdManagedStopRequest
): Promise<LoftdDecommissionStopSettlement> {
  const cancellation = await cancelRemoteLoftdManagedStop(options, request)
  return cancellation.outcome === 'canceled'
    ? { state: 'withdrawn', verdict: 'live', reason: 'The unclaimed stop was withdrawn.' }
    : settleLoftdDecommissionStop(options, request)
}
