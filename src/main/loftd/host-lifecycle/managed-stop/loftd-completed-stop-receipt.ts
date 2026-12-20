import { lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { z } from 'zod'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'
import {
  LOFTD_STOP_RECEIPTS_DIRNAME,
  LoftdCompletedStopReceiptSchema,
  LoftdManagedStopRequestSchema,
  LoftdDaemonRetirementRecordSchema,
  loftdManagedStopRequestKey,
  type LoftdCompletedStopReceipt,
  type LoftdDaemonRetirementRecord,
  type LoftdManagedStopRequest
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'
import {
  LEGACY_LOFTD_STOP_COMPLETED_KIND,
  LEGACY_LOFTD_STOP_RETIREMENT_KIND
} from '../../../../shared/legacy/orca-persisted-names'

const RECEIPT_MAX_BYTES = 64 * 1024

type ReceiptKind = 'completed' | 'retirement' | 'decision'

export function loftdStopReceiptPath(request: LoftdManagedStopRequest, kind: ReceiptKind): string {
  const { transactionId, instance } = LoftdManagedStopRequestSchema.parse(request)
  const suffix = kind === 'completed' ? '' : `.${kind}`
  return join(
    dirname(instance.lockPath),
    LOFTD_STOP_RECEIPTS_DIRNAME,
    `${transactionId}${suffix}.json`
  )
}

/** Absent returns null; mismatched request receipts throw. */
export function readLoftdStopReceipt<T extends { request: LoftdManagedStopRequest }>(
  request: LoftdManagedStopRequest,
  kind: ReceiptKind,
  schema: z.ZodType<T>
): T | null {
  const path = loftdStopReceiptPath(request, kind)
  try {
    if (!lstatSync(path).isFile()) {
      throw new Error('orcad_stop_receipt_unverifiable')
    }
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return null
    }
    throw error
  }
  const receipt = schema.parse(
    JSON.parse(readNodeFileSyncWithinLimit(path, RECEIPT_MAX_BYTES).buffer.toString('utf8'))
  )
  if (loftdManagedStopRequestKey(receipt.request) !== loftdManagedStopRequestKey(request)) {
    throw new Error('orcad_stop_receipt_mismatch')
  }
  return receipt
}

function writeReceipt(request: LoftdManagedStopRequest, kind: ReceiptKind, receipt: unknown): void {
  if (!writeDurableSecureJsonFile(loftdStopReceiptPath(request, kind), receipt)) {
    throw new Error('orcad_stop_receipt_permissions_unconfirmed')
  }
}

export function readLoftdCompletedStopReceipt(
  request: LoftdManagedStopRequest
): LoftdCompletedStopReceipt | null {
  return readLoftdStopReceipt(request, 'completed', LoftdCompletedStopReceiptSchema)
}

/** Persist only after proven exit and fsync even existing receipts.
 * Missing retirement records remain unverifiable. */
export function persistLoftdCompletedStopReceipt(
  request: LoftdManagedStopRequest,
  exitedAt: Date
): LoftdCompletedStopReceipt {
  const parsed = LoftdManagedStopRequestSchema.parse(request)
  const retirement = parsed.retireIdleDaemon
    ? (readLoftdDaemonRetirementRecord(parsed)?.retirement ?? 'unverifiable')
    : undefined
  const receipt = readLoftdCompletedStopReceipt(parsed) ?? {
    schemaVersion: 1 as const,
    kind: LEGACY_LOFTD_STOP_COMPLETED_KIND,
    request: parsed,
    exitedAt: exitedAt.toISOString(),
    ...(retirement ? { retirement } : {})
  }
  writeReceipt(parsed, 'completed', receipt)
  return receipt
}

export function readLoftdDaemonRetirementRecord(
  request: LoftdManagedStopRequest
): LoftdDaemonRetirementRecord | null {
  return readLoftdStopReceipt(request, 'retirement', LoftdDaemonRetirementRecordSchema)
}

export function persistLoftdDaemonRetirementRecord(
  request: LoftdManagedStopRequest,
  outcome: Pick<LoftdDaemonRetirementRecord, 'retirement' | 'liveSessions' | 'reason'>
): void {
  writeReceipt(request, 'retirement', {
    schemaVersion: 1,
    kind: LEGACY_LOFTD_STOP_RETIREMENT_KIND,
    request: LoftdManagedStopRequestSchema.parse(request),
    // Name fields explicitly; extra in-process fields would fail the strict schema.
    retirement: outcome.retirement,
    liveSessions: outcome.liveSessions,
    reason: outcome.reason
  })
}
