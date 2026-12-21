import type { LoftdActivationRecord } from './loftd-activation-record'
import { LOFTD_ACTIVATION_TRANSACTION_SCHEMA_VERSION } from './loftd-activation-transaction-schema'
import type { LoftdCandidateProcess } from './loftd-foreground-candidate-process'
import type {
  LoftdHostCrossingJournal,
  LoftdActivateTransaction,
  LoftdRollbackTransaction
} from './loftd-activation-transaction'

export function createLoftdActivationTransaction(options: {
  transactionId: string
  candidateVersion: string
  appVersion?: string
  recordBefore: LoftdActivationRecord
  snapshotDirName: string
  now: Date
  crossing?: LoftdHostCrossingJournal
}): LoftdActivateTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: LOFTD_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'activate',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    candidateVersion: options.candidateVersion,
    candidateAppVersion: options.appVersion ?? null,
    recordBefore: options.recordBefore,
    recordAfter: null,
    snapshot: {
      dirName: options.snapshotDirName,
      state: 'pending',
      ...(options.crossing ? { scope: 'data-root' as const } : {})
    },
    ...(options.crossing ? { crossing: options.crossing } : {})
  }
}

export function withLoftdActivationIncumbentStopped(
  transaction: LoftdActivateTransaction,
  now: Date
): LoftdActivateTransaction {
  return {
    ...transaction,
    phase: 'incumbent-stopped',
    updatedAt: now.toISOString()
  }
}

export function withLoftdActivationSnapshot(
  transaction: LoftdActivateTransaction,
  state: 'captured' | 'empty',
  now: Date
): LoftdActivateTransaction {
  return {
    ...transaction,
    phase: 'snapshot-captured',
    updatedAt: now.toISOString(),
    snapshot: { ...transaction.snapshot, state }
  }
}

export function withLoftdActivationCandidateProcess(
  transaction: LoftdActivateTransaction,
  candidateProcess: LoftdCandidateProcess,
  now: Date
): LoftdActivateTransaction {
  return { ...transaction, updatedAt: now.toISOString(), candidateProcess }
}

export function withLoftdActivationCandidateReady(
  transaction: LoftdActivateTransaction,
  recordAfter: LoftdActivationRecord,
  now: Date
): LoftdActivateTransaction {
  return {
    ...transaction,
    phase: 'candidate-ready',
    updatedAt: now.toISOString(),
    recordAfter
  }
}

export function createLoftdRollbackTransaction(options: {
  transactionId: string
  incumbentVersion: string
  targetVersion: string
  recordBefore: LoftdActivationRecord
  recordAfter: LoftdActivationRecord
  rescueDirName: string
  now: Date
}): LoftdRollbackTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: LOFTD_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'rollback',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    incumbentVersion: options.incumbentVersion,
    targetVersion: options.targetVersion,
    recordBefore: options.recordBefore,
    recordAfter: options.recordAfter,
    rescue: { dirName: options.rescueDirName, state: 'pending' }
  }
}

export function withLoftdRollbackPhase(
  { stopRequest: _stopRequest, ...transaction }: LoftdRollbackTransaction,
  phase: 'incumbent-stopped' | 'rollback-state-restored' | 'target-ready',
  now: Date
): LoftdRollbackTransaction {
  return { ...transaction, phase, updatedAt: now.toISOString() }
}

export function withLoftdRollbackRescue(
  transaction: LoftdRollbackTransaction,
  state: 'captured' | 'empty',
  now: Date
): LoftdRollbackTransaction {
  return {
    ...transaction,
    phase: 'rescue-captured',
    updatedAt: now.toISOString(),
    rescue: { dirName: transaction.rescue.dirName, state }
  }
}
