// Journal before mutation and retain until the recorded slot is restored; recordAfter/core matching determines commit during recovery.
import type { LoftdHostCrossingJournal } from './loftd-host-crossing'
import { LOFT_HOST_INSTALL_NAMES } from '../../../shared/loft-persisted-names'
import {
  parseLoftdActivationRecord,
  coreLoftdActivationRecord,
  serializeLoftdActivationRecord,
  withLegacyBaseKey,
  type LoftdActivationRecord
} from './loftd-activation-record'
import {
  type LOFTD_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
  LoftdActivationTransactionSchema
} from './loftd-activation-transaction-schema'
import {
  loftdDecommissionJournal,
  loftdDecommissionTransactionDefect,
  planLoftdDecommissionRecovery,
  type LoftdDecommissionRecoveryPlan,
  type LoftdDecommissionTransaction
} from '../lifecycle/loftd-decommission-transaction'
import { errorMessage } from '../../../shared/errors/error-message'
import type { LoftdCandidateProcess } from './loftd-foreground-candidate-process'
import { RELAY_INSTALL_LOCK_NAME } from '../../../shared/remote-runtime/relay/relay-install-lock-name'
import { loftdHostLayoutNames, type LoftdHostLayout } from '../install/loftd-host-layout'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import type { LoftdManagedStopRequest } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'

export const LOFTD_ACTIVATION_TRANSACTION_FILENAME = 'transaction.json'
export const LOFTD_ACTIVATION_TRANSACTION_DIRNAME = LOFT_HOST_INSTALL_NAMES.activationTransactionDir

export function loftdActivationTransactionRoot(
  host: RemoteHostPlatform,
  remoteHome: string,
  layout?: LoftdHostLayout
): string {
  const names = loftdHostLayoutNames(layout)
  return joinRemotePath(host, remoteHome, names.remoteDir, names.activationTransactionDir)
}

export function loftdActivationFenceLockDir(
  host: RemoteHostPlatform,
  remoteHome: string,
  layout?: LoftdHostLayout
): string {
  return joinRemotePath(
    host,
    loftdActivationTransactionRoot(host, remoteHome, layout),
    RELAY_INSTALL_LOCK_NAME
  )
}

export function loftdActivationTransactionPath(
  host: RemoteHostPlatform,
  remoteHome: string,
  layout?: LoftdHostLayout
): string {
  return joinRemotePath(
    host,
    loftdActivationTransactionRoot(host, remoteHome, layout),
    LOFTD_ACTIVATION_TRANSACTION_FILENAME
  )
}

export type LoftdSnapshotVerdict = {
  dirName: string
  state: 'pending' | 'captured' | 'empty'
  scope?: 'data-root'
}

export type LoftdActivateTransaction = {
  schemaVersion: typeof LOFTD_ACTIVATION_TRANSACTION_SCHEMA_VERSION
  transactionId: string
  operation: 'activate'
  phase: 'prepared' | 'incumbent-stopped' | 'snapshot-captured' | 'candidate-ready'
  startedAt: string
  updatedAt: string
  candidateVersion: string
  /** Retain the initiating app version when recovery finishes the activation commit. */
  candidateAppVersion?: string | null
  recordBefore: LoftdActivationRecord
  recordAfter: LoftdActivationRecord | null
  snapshot: LoftdSnapshotVerdict
  /** A foreground candidate has no slot PID file; journaled before it may take the profile. */
  candidateProcess?: LoftdCandidateProcess
  /** Moving off a 1.7.x install: `recordBefore` and the incumbent live there, under its own fence. */
  crossing?: LoftdHostCrossingJournal
}

export type { LoftdHostCrossingJournal }

export type LoftdRollbackTransaction = {
  schemaVersion: typeof LOFTD_ACTIVATION_TRANSACTION_SCHEMA_VERSION
  transactionId: string
  operation: 'rollback'
  phase:
    | 'prepared'
    | 'incumbent-stopped'
    | 'rescue-captured'
    | 'rollback-state-restored'
    | 'target-ready'
  startedAt: string
  updatedAt: string
  incumbentVersion: string
  targetVersion: string
  recordBefore: LoftdActivationRecord
  recordAfter: LoftdActivationRecord
  rescue: LoftdSnapshotVerdict
  stopRequest?: LoftdManagedStopRequest
}

export type LoftdActivationTransaction =
  | LoftdActivateTransaction
  | LoftdRollbackTransaction
  | LoftdDecommissionTransaction

type LoftdActivationTransactionReadResult =
  | { state: 'absent' }
  | { state: 'ok'; transaction: LoftdActivationTransaction }
  | { state: 'unreadable'; reason: string }

/** Recovery must quiesce the launched slot before undoing state. */
type LoftdTransactionRecoveryPlan =
  | { action: 'stabilize-committed'; activeVersion: string | null }
  /** Candidate passed readiness; only committing its journaled activation record remains. */
  | { action: 'finish-commit'; record: LoftdActivationRecord }
  | {
      action: 'undo'
      /** Slot that may have used state after the handoff. */
      launchedVersion: string | null
      activeVersion: string | null
      restoreState: LoftdSnapshotVerdict | null
      launchedFromState?: LoftdSnapshotVerdict | null
    }
  | LoftdDecommissionRecoveryPlan
  | { action: 'refuse'; code: string; reason: string }

export function parseLoftdActivationTransaction(
  raw: string | null
): LoftdActivationTransactionReadResult {
  if (raw === null || raw.trim() === '') {
    return { state: 'absent' }
  }
  let json: unknown
  try {
    json = JSON.parse(raw)
  } catch (error) {
    return unreadable(`transaction is not JSON: ${errorMessage(error)}`)
  }
  const parsed = LoftdActivationTransactionSchema.safeParse(json)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const path = issue?.path.length ? issue.path.join('.') : 'transaction'
    return unreadable(`${path} is invalid: ${issue?.message ?? 'unknown shape'}`)
  }
  const recordBefore = parseNestedRecord(parsed.data.recordBefore, 'recordBefore')
  if (recordBefore.state === 'unreadable') {
    return recordBefore
  }
  if (parsed.data.operation === 'decommission') {
    const after = parseNestedRecord(parsed.data.recordAfter, 'recordAfter')
    if (after.state === 'unreadable') {
      return after
    }
    const { dispatched, ...journal } = parsed.data
    const transaction = {
      ...journal,
      ...dispatched,
      recordBefore: recordBefore.record,
      recordAfter: after.record
    }
    const defect = loftdDecommissionTransactionDefect(transaction)
    return defect ? unreadable(defect) : { state: 'ok', transaction }
  }
  if (parsed.data.operation === 'activate') {
    const recordAfter =
      parsed.data.recordAfter === null
        ? null
        : parseNestedRecord(parsed.data.recordAfter, 'recordAfter')
    if (recordAfter?.state === 'unreadable') {
      return recordAfter
    }
    if (recordAfter && recordAfter.record.active !== parsed.data.candidateVersion) {
      return unreadable('recordAfter does not activate candidateVersion')
    }
    return {
      state: 'ok',
      transaction: {
        ...parsed.data,
        recordBefore: recordBefore.record,
        recordAfter: recordAfter?.record ?? null
      }
    }
  }
  const recordAfter = parseNestedRecord(parsed.data.recordAfter, 'recordAfter')
  if (recordAfter.state === 'unreadable') {
    return recordAfter
  }
  if (
    recordBefore.record.active !== parsed.data.incumbentVersion ||
    recordBefore.record.previous !== parsed.data.targetVersion
  ) {
    return unreadable('rollback versions do not match recordBefore')
  }
  if (
    recordAfter.record.active !== parsed.data.targetVersion ||
    recordAfter.record.previous !== null ||
    recordAfter.record.snapshot !== null
  ) {
    return unreadable('recordAfter is not a completed rollback record')
  }
  return {
    state: 'ok',
    transaction: {
      ...parsed.data,
      recordBefore: recordBefore.record,
      recordAfter: recordAfter.record
    }
  }
}

export function serializeLoftdActivationTransaction(
  transaction: LoftdActivationTransaction & { fenceToken?: string }
): string {
  // Decommission serialization must preserve any existing fenceToken.
  const journal =
    transaction.operation === 'decommission' ? loftdDecommissionJournal(transaction) : transaction
  return `${JSON.stringify(journal, withLegacyBaseKey, 2)}\n`
}

export function planLoftdTransactionRecovery(
  transaction: LoftdActivationTransaction,
  currentRecord: LoftdActivationRecord
): LoftdTransactionRecoveryPlan {
  if (transaction.operation === 'decommission') {
    const committed = sameLoftdActivationRecord(currentRecord, transaction.recordAfter)
    return committed || sameLoftdActivationRecord(currentRecord, transaction.recordBefore)
      ? planLoftdDecommissionRecovery(transaction, committed)
      : recordChangedRefusal(transaction)
  }
  if (
    transaction.recordAfter &&
    sameLoftdActivationRecord(currentRecord, transaction.recordAfter)
  ) {
    return {
      action: 'stabilize-committed',
      activeVersion: transaction.recordAfter.active
    }
  }
  if (!sameLoftdActivationRecord(currentRecord, transaction.recordBefore)) {
    return recordChangedRefusal(transaction)
  }
  if (transaction.phase === 'candidate-ready' || transaction.phase === 'target-ready') {
    return {
      action: 'finish-commit',
      record: transaction.recordAfter ?? neverRecord()
    }
  }
  if (transaction.operation === 'activate') {
    // Launch follows a durable snapshot verdict.
    const launched = transaction.phase === 'snapshot-captured'
    return {
      action: 'undo',
      launchedVersion: launched ? transaction.candidateVersion : null,
      activeVersion: transaction.recordBefore.active,
      restoreState: launched ? transaction.snapshot : null
    }
  }
  // Rescue holds incumbent state; restore it once target-state replacement may have begun.
  const replaced = transaction.phase === 'rollback-state-restored'
  const rescued = replaced || transaction.phase === 'rescue-captured'
  return {
    action: 'undo',
    launchedVersion: replaced ? transaction.targetVersion : null,
    activeVersion: transaction.incumbentVersion,
    // A mid-restore crash retains rescue-captured even when live state is already partly replaced.
    restoreState: rescued ? transaction.rescue : null,
    launchedFromState: replaced ? rollbackStartingState(transaction) : null
  }
}

export function rollbackStartingState(
  transaction: Pick<LoftdRollbackTransaction, 'recordBefore'>
): LoftdSnapshotVerdict | null {
  const snapshot = transaction.recordBefore.snapshot
  return snapshot ? { dirName: snapshot.dirName, state: 'captured' } : null
}

export function sameLoftdActivationRecord(
  left: LoftdActivationRecord,
  right: LoftdActivationRecord
): boolean {
  return (
    serializeLoftdActivationRecord(coreLoftdActivationRecord(left)) ===
    serializeLoftdActivationRecord(coreLoftdActivationRecord(right))
  )
}

function parseNestedRecord(
  value: unknown,
  field: string
): { state: 'ok'; record: LoftdActivationRecord } | { state: 'unreadable'; reason: string } {
  const parsed = parseLoftdActivationRecord(JSON.stringify(value))
  return parsed.state === 'ok'
    ? { state: 'ok', record: parsed.record }
    : unreadable(
        `${field} is invalid: ${parsed.state === 'absent' ? 'record is absent' : parsed.reason}`
      )
}

function recordChangedRefusal(
  transaction: LoftdActivationTransaction
): Extract<LoftdTransactionRecoveryPlan, { action: 'refuse' }> {
  return {
    action: 'refuse',
    code: 'loftd_recovery_activation_record_changed',
    reason:
      `The activation record matches neither side of the interrupted ${transaction.operation}. ` +
      'Preserving the activation fence for operator inspection.'
  }
}

function neverRecord(): never {
  throw new Error('A committed phase must carry its record; the schema enforces this.')
}

function unreadable(reason: string): { state: 'unreadable'; reason: string } {
  return { state: 'unreadable', reason }
}
