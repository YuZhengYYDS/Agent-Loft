// A crossing verifies the 1.8.0 candidate on the 1.7.x data root, so a rejection can restart 1.7.x on
// untouched data. Once committed, the server restarts on the 1.8.0 root and its startup moves the data.
import type { LoftdTerminalCensus } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import type { LoftdUpdatePlan } from './loftd-activation-census'
import {
  launchLoftdSlot,
  stopLoftdSlot,
  type LoftdSlotIdentity,
  type LoftdSlotOptions
} from './loftd-recovery-slot'
import {
  markCrossingSnapshotForPrune,
  prunePendingCrossingSnapshots
} from './loftd-crossing-snapshot-prune'
import { loftdSnapshotPath } from './loftd-incumbent-recovery'

export const LOFTD_HOST_CROSSING_WAITS_FOR_IDLE_CODE = 'loftd_host_crossing_waits_for_idle' as const

type Planner = (
  census: LoftdTerminalCensus,
  hostDaemonProtocols?: readonly number[]
) => LoftdUpdatePlan

/** Live 1.7.x terminals keep the old data root open, and force cannot move it under them. */
export function crossingPlanner(planFor: Planner, crossing: boolean): Planner {
  if (!crossing) {
    return planFor
  }
  return (census, hostDaemonProtocols) =>
    census.liveSessions === 0
      ? planFor(census, hostDaemonProtocols)
      : {
          action: 'defer',
          code: LOFTD_HOST_CROSSING_WAITS_FOR_IDLE_CODE,
          reason:
            'This host runs Agent Loft 1.7 with open terminals. Agent Loft 1.8 moves its server and data ' +
            'once those terminals end; until then the 1.7 server keeps serving.'
        }
}

/**
 * Best effort: a failure leaves the committed slot stopped or on the old root, and the next connect
 * wakes it on the new root, whose startup refuses while anything still holds the old one.
 */
export async function serveCrossedSlotFromLoftDataRoot(
  options: LoftdSlotOptions,
  identity: LoftdSlotIdentity,
  crossing: { loftUserDataDir?: string } | undefined,
  snapshot: { dirName: string }
): Promise<void> {
  const loftUserDataDir = crossing?.loftUserDataDir
  if (!loftUserDataDir || options.userDataDir === loftUserDataDir) {
    return
  }
  // The only pre-move copy stays until the new server proves ready, here or on a later wake.
  await markCrossingSnapshotForPrune(options, loftdSnapshotPath(options, snapshot.dirName))
  try {
    const stopped = await stopLoftdSlot(options, identity.remoteDir, true)
    if (stopped !== 'stopped' && stopped !== 'already-exited') {
      console.warn(
        `[loftd] crossed slot did not stop (${stopped}); its data moves on the next start`
      )
      return
    }
    await launchLoftdSlot({ ...options, userDataDir: loftUserDataDir }, identity)
  } catch (error) {
    console.warn(`[loftd] crossed slot did not restart on ${loftUserDataDir}: ${String(error)}`)
    return
  }
  await prunePendingCrossingSnapshots(options)
}
