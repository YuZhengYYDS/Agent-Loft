import {
  loftdActivationTransactionPath,
  parseLoftdActivationTransaction,
  serializeLoftdActivationTransaction,
  type LoftdActivationTransaction
} from './loftd-activation-transaction'
import {
  readBoundedLoftdRemoteRecord,
  writeAtomicLoftdRemoteRecord
} from '../install/loftd-remote-record-file'
import type { LoftdRemoteExecTarget } from '../install/loftd-remote-runtime-control'
import { currentLoftdFence } from './loftd-activation-fence-scope'

const LOFTD_ACTIVATION_TRANSACTION_MAX_BYTES = 64 * 1024

type LoftdActivationTransactionStoreOptions = LoftdRemoteExecTarget & { remoteHome: string }

/** Only verified absence returns null; unreadable journals retain the fence. */
export async function readLoftdActivationTransaction(
  options: LoftdActivationTransactionStoreOptions
): Promise<LoftdActivationTransaction | null> {
  const read = await readBoundedLoftdRemoteRecord(
    options,
    loftdActivationTransactionPath(options.host, options.remoteHome, options.hostLayout),
    LOFTD_ACTIVATION_TRANSACTION_MAX_BYTES
  )
  const parsed = parseLoftdActivationTransaction(read.state === 'present' ? read.raw : null)
  if (parsed.state === 'unreadable') {
    throw new Error(`Cannot read this host's orcad activation transaction: ${parsed.reason}`)
  }
  return parsed.state === 'ok' ? parsed.transaction : null
}

/** Stamp each write with its fence generation so release cannot delete another holder's journal. */
export function writeLoftdActivationTransaction(
  options: LoftdActivationTransactionStoreOptions,
  transaction: LoftdActivationTransaction
): Promise<void> {
  const fenceToken = currentLoftdFence()?.token
  return writeAtomicLoftdRemoteRecord(
    options,
    loftdActivationTransactionPath(options.host, options.remoteHome, options.hostLayout),
    serializeLoftdActivationTransaction(fenceToken ? { ...transaction, fenceToken } : transaction)
  )
}
