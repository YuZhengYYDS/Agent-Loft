import { LoftdCrashLoopError, wakeManagedLoftdUnlessCrashLooping } from './loftd-managed-crash-loop'
import { wakeStoppedManagedLoftd } from './loftd-managed-wake'
import type { LoftdSlotOptions } from '../activation/loftd-recovery-slot'

/** Already-active deploys launch nothing; wake that slot only on proven exit, including after reboot. Return whether it was started. */
export async function wakeAlreadyActiveLoftd(
  options: LoftdSlotOptions,
  /** SSH-managed hosts share the crash-loop brake with every other automatic wake. */
  managed?: { environmentId: string; hostLabel: string }
): Promise<boolean> {
  const wake = managed
    ? await wakeManagedLoftdUnlessCrashLooping(managed.environmentId, managed.hostLabel, options)
    : await wakeStoppedManagedLoftd(options)
  if (wake.outcome === 'crash-loop') {
    throw new LoftdCrashLoopError(wake.detail)
  }
  if (wake.outcome === 'recovery-refused') {
    throw new Error(wake.reason)
  }
  return wake.outcome === 'started'
}
