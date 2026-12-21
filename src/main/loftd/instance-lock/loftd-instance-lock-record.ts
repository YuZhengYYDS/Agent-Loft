import { LOFT_LOFTD_LIFECYCLE_NAMES } from '../../../shared/loft-persisted-names'
import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { readBoundedLockFile } from './loftd-instance-lock-reclaim'
import { LEGACY_LOFTD_LOCK_ROLE } from '../../../shared/legacy/orca-persisted-names'

const LoftdLockRecordSchema = lazyZodSchema(() =>
  z.object({
    pid: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    /** Null means PID alone supplies the weaker fence. */
    startedAtMs: z.number().finite().nonnegative().nullable(),
    /** Drift-free Linux identity; tolerate unknown future encodings without losing the whole record. */
    linuxStartTicks: z.string().regex(/^\d+$/).max(32).optional().catch(undefined),
    bootId: z.string().min(1).max(255).optional().catch(undefined),
    identity: z.string().min(1).max(1_024),
    version: z.string().min(1).max(255),
    acquiredAt: z.iso.datetime({ offset: true }),
    nonce: z.string().min(1).max(255),
    /** Older pre-desktop-sharing records omit role. */
    role: z
      .enum([LOFT_LOFTD_LIFECYCLE_NAMES.lockRole, LEGACY_LOFTD_LOCK_ROLE, 'desktop'])
      .optional(),
    /** Shared homes require machine identity: foreign PIDs establish no local liveness. */
    machineIdentity: z.string().min(1).max(255).optional().catch(undefined),
    /** Optional legacy-compatible hostname for stale-lock reclaim hints. */
    host: z.string().min(1).max(255).optional().catch(undefined),
    /** Set by builds that use the 1.8.0 file names; a live holder without it is a 1.7.x process. */
    names: z.string().min(1).max(32).optional().catch(undefined)
  })
)

export type LoftdLockRecord = z.infer<typeof LoftdLockRecordSchema>

/** Unreadable/malformed/oversized/absent returns null; this does not prove the lock is free. */
export function readLoftdInstanceLockRecord(path: string): LoftdLockRecord | null {
  return parseLoftdInstanceLockRecord(readBoundedLockFile(path) ?? '')
}

export function parseLoftdInstanceLockRecord(content: string): LoftdLockRecord | null {
  try {
    const result = LoftdLockRecordSchema.safeParse(JSON.parse(content))
    return result.success ? result.data : null
  } catch {
    return null
  }
}

export function describeLockHolder(record: LoftdLockRecord): string {
  return record.role === 'desktop' ? 'The Agent Loft desktop app' : 'Another orcad'
}
