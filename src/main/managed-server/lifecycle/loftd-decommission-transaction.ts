// Only process-exited may commit; dispatched phases nest under prepared for released readers.
import {
  serializeLoftdActivationRecord,
  withDeactivatedVersion,
  withDeactivatedVersionCommitted,
  type LoftdActivationRecord
} from '../activation/loftd-activation-record'
import { LOFTD_ACTIVATION_TRANSACTION_SCHEMA_VERSION } from '../activation/loftd-activation-transaction-schema'
import type { LoftdManagedStopRequest } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'

export type LoftdDecommissionTransaction = {
  schemaVersion: typeof LOFTD_ACTIVATION_TRANSACTION_SCHEMA_VERSION
  transactionId: string
  operation: 'decommission'
  phase: 'prepared' | 'stop-dispatched' | 'process-exited'
  startedAt: string
  updatedAt: string
  activeVersion: string
  recordBefore: LoftdActivationRecord
  recordAfter: LoftdActivationRecord
  request: LoftdManagedStopRequest | null
}

/** Released desktops drop this field. */
type LoftdDecommissionDispatch = {
  phase: 'stop-dispatched' | 'process-exited'
  request: LoftdManagedStopRequest
}

type LoftdDecommissionJournal = Omit<LoftdDecommissionTransaction, 'phase' | 'request'> & {
  phase: 'prepared'
  request: null
  dispatched?: LoftdDecommissionDispatch
}

export type LoftdDecommissionRecoveryPlan =
  | { action: 'confirm-decommissioned'; version: string; record: LoftdActivationRecord | null }
  /** Completion or cancellation must settle a possibly delivered request. */
  | { action: 'resume-stop'; request: LoftdManagedStopRequest; record: LoftdActivationRecord }
  | { action: 'keep-serving'; version: string }

export function createLoftdDecommissionTransaction(options: {
  transactionId: string
  recordBefore: LoftdActivationRecord & { active: string }
  now: Date
}): LoftdDecommissionTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: LOFTD_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'decommission',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    activeVersion: options.recordBefore.active,
    recordBefore: options.recordBefore,
    recordAfter: withDeactivatedVersion(options.recordBefore),
    request: null
  }
}

export function withLoftdDecommissionStopDispatched(
  transaction: LoftdDecommissionTransaction,
  request: LoftdManagedStopRequest,
  now: Date
): LoftdDecommissionTransaction {
  return { ...transaction, phase: 'stop-dispatched', updatedAt: now.toISOString(), request }
}

export function withLoftdDecommissionProcessExited(
  transaction: LoftdDecommissionTransaction,
  now: Date
): LoftdDecommissionTransaction {
  return { ...transaction, phase: 'process-exited', updatedAt: now.toISOString() }
}

/** Keep top-level prepared so released readers relaunch the recorded build instead of downgrading.
 * Their parser drops dispatched; their completed-stop path loses activeAppVersion protection. */
export function loftdDecommissionJournal(
  transaction: LoftdDecommissionTransaction
): LoftdDecommissionJournal {
  const { phase, request, ...rest } = transaction
  return phase === 'prepared' || !request
    ? { ...rest, phase: 'prepared', request: null }
    : { ...rest, phase: 'prepared', request: null, dispatched: { phase, request } }
}

export function loftdDecommissionTransactionDefect(
  transaction: LoftdDecommissionTransaction
): string | null {
  if (transaction.recordBefore.active !== transaction.activeVersion) {
    return 'decommission version does not match recordBefore'
  }
  if (
    serializeLoftdActivationRecord(transaction.recordAfter) !==
    serializeLoftdActivationRecord(withDeactivatedVersion(transaction.recordBefore))
  ) {
    return 'recordAfter is not the deactivated recordBefore'
  }
  if (transaction.request && transaction.request.version !== transaction.activeVersion) {
    return 'stop request names another version'
  }
  return null
}

export function planLoftdDecommissionRecovery(
  transaction: LoftdDecommissionTransaction,
  committed: boolean
): LoftdDecommissionRecoveryPlan {
  if (committed) {
    return { action: 'confirm-decommissioned', version: transaction.activeVersion, record: null }
  }
  if (transaction.phase === 'process-exited') {
    return {
      action: 'confirm-decommissioned',
      version: transaction.activeVersion,
      record: committedLoftdDecommissionRecord(transaction)
    }
  }
  if (transaction.phase === 'stop-dispatched' && transaction.request) {
    return {
      action: 'resume-stop',
      request: transaction.request,
      record: committedLoftdDecommissionRecord(transaction)
    }
  }
  return { action: 'keep-serving', version: transaction.activeVersion }
}

/** Preserve advisory fields alongside the journaled recordAfter. */
export function committedLoftdDecommissionRecord(
  transaction: LoftdDecommissionTransaction
): LoftdActivationRecord {
  return withDeactivatedVersionCommitted(transaction.recordBefore)
}
