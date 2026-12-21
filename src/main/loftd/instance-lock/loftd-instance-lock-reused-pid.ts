import { LoftdInstanceLockError } from './loftd-data-root-privacy'
import type { LoftdLockRecord } from './loftd-instance-lock-record'

export function possiblyReusedPidError(
  lockPath: string,
  existing: LoftdLockRecord,
  processName: (pid: number) => string | null
): LoftdInstanceLockError {
  const name = processName(existing.pid)
  const holder = existing.role === 'desktop' ? 'the Agent Loft desktop app' : 'orcad'
  return new LoftdInstanceLockError(
    'loftd_instance_lock_held',
    `The orcad instance lock at ${lockPath} names pid ${existing.pid}, which is still running ` +
      `(as ${name ? `"${name}"` : 'an unknown program'}). This lock, written by ${holder} at ` +
      `${existing.acquiredAt}, does not record which boot it came from, so Agent Loft cannot tell ` +
      `whether that process is still ${holder} or an unrelated program that reused the PID. ` +
      `If you are sure ${holder} is not running for this data root, delete ${lockPath} and ` +
      'try again, or use a different AGENT_LOFT_USER_DATA.'
  )
}
