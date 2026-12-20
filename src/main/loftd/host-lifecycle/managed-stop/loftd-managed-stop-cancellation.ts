import { rmSync } from 'node:fs'
import type {
  LoftdManagedStopCancellation,
  LoftdManagedStopRequest
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'
import { claimLoftdManagedStopDecision } from './loftd-managed-stop-decision'
import {
  loftdManagedStopRequestPath,
  readLoftdManagedStopRequest
} from './loftd-managed-stop-request'

/** Dispatched stops cannot be canceled; their completion verdict remains authoritative. */
export function cancelLoftdManagedStop(
  request: LoftdManagedStopRequest,
  standingCancellation: 'canceled' | null = null
): LoftdManagedStopCancellation['outcome'] {
  const outcome = standingCancellation ?? claimLoftdManagedStopDecision(request, 'canceled')
  if (outcome === 'canceled') {
    withdrawLoftdManagedStopRequest(request)
  }
  return outcome
}

export function withdrawLoftdManagedStopRequest(request: LoftdManagedStopRequest): void {
  const path = loftdManagedStopRequestPath(request.instance)
  try {
    if (readLoftdManagedStopRequest(path).transactionId === request.transactionId) {
      rmSync(path, { force: true })
    }
  } catch {
    // The persisted decision fences this transaction even if its request is gone.
  }
}
