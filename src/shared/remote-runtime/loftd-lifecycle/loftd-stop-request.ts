import { LOFT_LOFTD_LIFECYCLE_NAMES } from '../../loft-persisted-names'
/** Stop files reach only the watching loftd; signals from stale PID records could stop an unrelated reused process. */
import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { openEnum } from '../../validation/zod-salvage'
import {
  LEGACY_LOFTD_STOP_CANCELLATION_KIND,
  LEGACY_LOFTD_STOP_COMPLETED_KIND,
  LEGACY_LOFTD_STOP_COMPLETION_KIND,
  LEGACY_LOFTD_STOP_DECISION_KIND,
  LEGACY_LOFTD_STOP_RETIREMENT_KIND,
  LEGACY_DAEMON_STOP_RECEIPTS_DIR
} from '../../legacy/orca-persisted-names'

/** Plain request in the slot directory: the same graceful stop as SIGTERM. */
export const LOFTD_STOP_REQUEST_FILENAME = '.orcad-stop-request'
/** Prefix of an instance-bound request in the data root; older listeners never match it. */
export const ORCAD_MANAGED_STOP_REQUEST_PREFIX = '.orcad-managed-stop-request'
export const LOFTD_MANAGED_STOP_REQUEST_MAX_BYTES = 32 * 1024
// A stopped server and its stopper claim the decision here by link(2), across 1.7.x and 1.8.0.
export const LOFTD_STOP_RECEIPTS_DIRNAME = LEGACY_DAEMON_STOP_RECEIPTS_DIR
export const LOFTD_COMPLETE_MANAGED_STOP_FLAG = '--complete-managed-stop'
/** Names a staged request file instead of inline JSON; Windows hosts never put the JSON on argv. */
export const LOFTD_MANAGED_STOP_REQUEST_FILE_FLAG = '--request-file'

/** One loftd process: its PID, start time, and the instance lock record it published. */
export const LoftdManagedStopInstanceSchema = lazyZodSchema(() =>
  z.object({
    pid: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    startedAtMs: z.number().finite().nonnegative().nullable(),
    /** Linux only, copied from the lock; older clients omit it and older slots drop it. */
    linuxStartTicks: z.string().regex(/^\d+$/).max(32).optional().catch(undefined),
    bootId: z.string().min(1).max(255).optional().catch(undefined),
    nonce: z.string().min(1).max(255),
    lockPath: z.string().min(1).max(4096)
  })
)

// A distinct version prevents an older reader from dropping the fence when it recovers a request.
export const LoftdManagedStopRequestSchema = lazyZodSchema(() =>
  z
    .object({
      schemaVersion: z.union([z.literal(1), z.literal(2)]),
      transactionId: z.uuid(),
      version: z.string().min(1).max(255),
      runtimeId: z.string().min(1).max(255),
      instance: LoftdManagedStopInstanceSchema,
      /** Host-clock expiry of the census admission fence owned by this transaction. */
      admissionDeadline: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
      /** Best effort: also retire the terminal daemon if it is provably idle. Never blocks the stop. */
      retireIdleDaemon: z.literal(true).optional()
    })
    .refine(
      (request) => (request.schemaVersion === 2) === (request.admissionDeadline !== undefined)
    )
)

export type LoftdManagedStopInstance = z.infer<typeof LoftdManagedStopInstanceSchema>
export type LoftdManagedStopRequest = z.infer<typeof LoftdManagedStopRequestSchema>

/** Equality key for a request; omits the incarnation, which an older client recovering it drops. */
export function loftdManagedStopRequestKey(request: LoftdManagedStopRequest): string {
  const { instance, ...rest } = LoftdManagedStopRequestSchema.parse(request)
  const { linuxStartTicks: _ticks, bootId: _bootId, ...bound } = instance
  return JSON.stringify({ ...rest, instance: bound })
}
/** What a stopping loftd must match before a managed request may stop it. */
export type LoftdManagedStopContext = Omit<
  LoftdManagedStopRequest,
  'schemaVersion' | 'transactionId' | 'admissionDeadline'
>

const STOP_VERDICTS = ['live', 'unverifiable', 'exited'] as const
const RETIREMENT_VERDICTS = ['retired', 'live', 'unverifiable'] as const

/** The execution host's verdict; `exited` only on proof, never on silence. */
export const LoftdManagedStopVerdictSchema = lazyZodSchema(() => z.enum(STOP_VERDICTS))

/** `retired` only when the daemon accepted; a busy daemon stays up and keeps its terminals. */
export const LoftdDaemonRetirementVerdictSchema = lazyZodSchema(() => z.enum(RETIREMENT_VERDICTS))

// Read by clients older than the slot that printed them: unknown fields and arms degrade.
export const LoftdManagedStopCompletionSchema = lazyZodSchema(() =>
  z.object({
    ...LoftdManagedStopRequestSchema.shape,
    kind: z.enum([LOFT_LOFTD_LIFECYCLE_NAMES.stopCompletion, LEGACY_LOFTD_STOP_COMPLETION_KIND]),
    verdict: openEnum(STOP_VERDICTS, 'unverifiable'),
    receiptPersisted: z.boolean(),
    /** For a request that asked to retire the daemon, the outcome its receipt recorded. */
    retirement: openEnum(RETIREMENT_VERDICTS, 'unverifiable').optional()
  })
)

/** What the stopping loftd observed about its daemon, written before it exits. */
export const LoftdDaemonRetirementRecordSchema = lazyZodSchema(() =>
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.enum([LOFT_LOFTD_LIFECYCLE_NAMES.stopRetirement, LEGACY_LOFTD_STOP_RETIREMENT_KIND]),
    request: LoftdManagedStopRequestSchema,
    retirement: LoftdDaemonRetirementVerdictSchema,
    liveSessions: z.number().int().nonnegative().nullable(),
    reason: z.string().max(4096).nullable()
  })
)

export const LoftdCompletedStopReceiptSchema = lazyZodSchema(() =>
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.enum([LOFT_LOFTD_LIFECYCLE_NAMES.stopCompleted, LEGACY_LOFTD_STOP_COMPLETED_KIND]),
    request: LoftdManagedStopRequestSchema,
    exitedAt: z.iso.datetime({ offset: true }),
    /** Present only when the request asked to retire the daemon. */
    retirement: LoftdDaemonRetirementVerdictSchema.optional()
  })
)

export type LoftdManagedStopVerdict = z.infer<typeof LoftdManagedStopVerdictSchema>
export type LoftdManagedStopCompletion = z.infer<typeof LoftdManagedStopCompletionSchema>
export type LoftdCompletedStopReceipt = z.infer<typeof LoftdCompletedStopReceiptSchema>
export type LoftdDaemonRetirementVerdict = z.infer<typeof LoftdDaemonRetirementVerdictSchema>
export type LoftdDaemonRetirementRecord = z.infer<typeof LoftdDaemonRetirementRecordSchema>

export const LOFTD_CANCEL_MANAGED_STOP_FLAG = '--cancel-managed-stop'
/** Readiness `health.stopRequests`: this build consumes stop files and both commands above. */
export const ORCAD_STOP_REQUESTS_CAPABILITY = 1

/** Exclusive per-transaction creation ensures only loftd dispatch or client cancellation can win. */
export const LoftdManagedStopDecisionSchema = lazyZodSchema(() =>
  z.strictObject({
    schemaVersion: z.literal(1),
    kind: z.enum([LOFT_LOFTD_LIFECYCLE_NAMES.stopDecision, LEGACY_LOFTD_STOP_DECISION_KIND]),
    request: LoftdManagedStopRequestSchema,
    decision: z.enum(['dispatched', 'canceled'])
  })
)

/** `dispatched` means loftd already acted on the request; the caller must await its exit. */
export const LoftdManagedStopCancellationSchema = lazyZodSchema(() =>
  z.object({
    ...LoftdManagedStopRequestSchema.shape,
    kind: z.enum([
      LOFT_LOFTD_LIFECYCLE_NAMES.stopCancellation,
      LEGACY_LOFTD_STOP_CANCELLATION_KIND
    ]),
    // Unknown degrades to `dispatched`: the caller then awaits exit rather than assume a cancel.
    outcome: openEnum(['canceled', 'dispatched'], 'dispatched')
  })
)

export type LoftdManagedStopDecision = z.infer<typeof LoftdManagedStopDecisionSchema>
export type LoftdManagedStopCancellation = z.infer<typeof LoftdManagedStopCancellationSchema>
