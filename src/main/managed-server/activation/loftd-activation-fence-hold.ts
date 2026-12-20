/** Retry live fences later, clear abandoned bare fences, and require recovery for interrupted journaled state. */
import {
  loftdActivationFenceExists,
  withStaleLoftdActivationRecoveryLock,
  type LoftdActivationLockOptions
} from './loftd-activation-lock'
import { readLoftdActivationTransaction } from './loftd-activation-transaction-store'
import { loftdActivationFenceLockDir } from './loftd-activation-transaction'
import { isRelayInstallLockStale } from '../install/remote-install-lock'
import { findExitedOwnLockToken } from './loftd-exited-own-lock'
import { loftdRemoteBaseDir } from '../install/loftd-remote-windows-node'

export const LOFTD_ACTIVATION_FENCE_BUSY_CODE = 'loftd_activation_fence_busy'
const LOFTD_ACTIVATION_RECOVERY_REQUIRED_CODE = 'loftd_activation_recovery_required'

type LoftdActivationFenceRefusal = {
  code: string
  reason: string
  /** Bare stale fence cleared; the caller may retry immediately. */
  cleared?: true
}

export async function loftdActivationFenceRefusal(
  options: LoftdActivationLockOptions,
  attempt: string
): Promise<LoftdActivationFenceRefusal> {
  const lockDir = loftdActivationFenceLockDir(options.host, options.remoteHome, options.hostLayout)
  const journal = (await readLoftdActivationTransaction(options).catch(() => null)) !== null
  const baseDir = loftdRemoteBaseDir(options.host, options.remoteHome, options.hostLayout)
  const stale =
    (await findExitedOwnLockToken(options, lockDir, { baseDir, guardsStateMutation: true })) !==
      null || (await isRelayInstallLockStale(options.conn, lockDir, options.host))
  if (stale && !journal && (await clearAbandonedFence(options))) {
    return {
      code: LOFTD_ACTIVATION_FENCE_BUSY_CODE,
      reason: `An abandoned fence held this host and was cleared; the ${attempt} is retried.`,
      cleared: true
    }
  }
  const stuck = stale || (journal && !(await loftdActivationFenceExists(options).catch(() => true)))
  return stuck
    ? {
        code: LOFTD_ACTIVATION_RECOVERY_REQUIRED_CODE,
        reason: `An interrupted update or stop holds this host, so the ${attempt} did not start. Recover it first.`
      }
    : {
        code: LOFTD_ACTIVATION_FENCE_BUSY_CODE,
        reason: `Another run is changing this host’s Agent Loft server, so the ${attempt} did not start. It is retried on a later connect.`
      }
}

/** Drop a stale fence only after rechecking under takeover that no journal appeared. */
async function clearAbandonedFence(options: LoftdActivationLockOptions): Promise<boolean> {
  try {
    return await withStaleLoftdActivationRecoveryLock(options, async (lock) => {
      if (await readLoftdActivationTransaction(options)) {
        lock.retain()
        return false
      }
      return true
    })
  } catch {
    // Failed takeover leaves the fence intact for normal refusal classification.
    return false
  }
}
