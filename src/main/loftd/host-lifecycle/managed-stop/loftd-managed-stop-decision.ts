// Exclusive hard links arbitrate stop versus cancel; cancel cannot succeed once dispatch wins.
import { linkSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  LoftdManagedStopDecisionSchema,
  LoftdManagedStopRequestSchema,
  type LoftdManagedStopDecision,
  type LoftdManagedStopRequest
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'
import { loftdStopReceiptPath, readLoftdStopReceipt } from './loftd-completed-stop-receipt'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'
import { LEGACY_LOFTD_STOP_DECISION_KIND } from '../../../../shared/legacy/orca-persisted-names'

type LoftdManagedStopDecisionValue = LoftdManagedStopDecision['decision']

export function readLoftdManagedStopDecision(
  request: LoftdManagedStopRequest
): LoftdManagedStopDecisionValue | null {
  return readLoftdStopReceipt(request, 'decision', LoftdManagedStopDecisionSchema)?.decision ?? null
}

export function claimLoftdManagedStopDecision(
  input: LoftdManagedStopRequest,
  decision: LoftdManagedStopDecisionValue
): LoftdManagedStopDecisionValue
export function claimLoftdManagedStopDecision(
  input: LoftdManagedStopRequest,
  decision: LoftdManagedStopDecisionValue,
  mayClaim: () => boolean
): LoftdManagedStopDecisionValue | null
export function claimLoftdManagedStopDecision(
  input: LoftdManagedStopRequest,
  decision: LoftdManagedStopDecisionValue,
  mayClaim?: () => boolean
): LoftdManagedStopDecisionValue | null {
  const request = LoftdManagedStopRequestSchema.parse(input)
  const path = loftdStopReceiptPath(request, 'decision')
  const staged = `${path}.${process.pid}.${randomUUID()}.staged`
  const record: LoftdManagedStopDecision = {
    schemaVersion: 1,
    kind: LEGACY_LOFTD_STOP_DECISION_KIND,
    request,
    decision
  }
  if (!writeDurableSecureJsonFile(staged, record)) {
    rmSync(staged, { force: true })
    throw new Error('loftd_managed_stop_decision_permissions_unconfirmed')
  }
  try {
    const canClaim = mayClaim?.() ?? true
    if (canClaim) {
      try {
        linkSync(staged, path)
        return decision
      } catch (error) {
        if (!hasErrorCode(error, 'EEXIST')) {
          throw error
        }
      }
    }
    // Expiration prevents a new claim. A committed decision still owns the stop.
    const standing = readLoftdManagedStopDecision(request)
    if (!standing && canClaim) {
      throw new Error('loftd_managed_stop_decision_unverifiable')
    }
    return standing
  } finally {
    try {
      rmSync(staged, { force: true })
    } catch (error) {
      console.warn('[orcad] could not remove staged managed-stop decision:', error)
    }
  }
}
