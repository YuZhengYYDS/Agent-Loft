// Kept apart from the crossing planner: recovery runs in the CLI, which must not pull in the deploy graph.
import type { ServeReadiness } from '../../server/serve-readiness'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { execLoftdRemote } from '../install/loftd-remote-runtime-control'
import {
  ensureLoftdSlotServing,
  stopLoftdSlot,
  type LoftdSlotIdentity,
  type LoftdSlotOptions
} from './loftd-recovery-slot'

/**
 * Recovery of a committed move: the slot may still run on the 1.7.x root (the restart never
 * happened), so it is stopped there first. Once the old root is gone it already serves the new one.
 */
export async function serveCommittedCrossing(
  onLegacyRoot: LoftdSlotOptions,
  identity: LoftdSlotIdentity,
  loftUserDataDir: string
): Promise<ServeReadiness> {
  const root = quotePosixShell(onLegacyRoot.userDataDir)
  const oldRootInUse = (
    await execLoftdRemote(onLegacyRoot, `if [ -d ${root} ] && [ ! -L ${root} ]; then echo DIR; fi`)
  ).includes('DIR')
  if (oldRootInUse) {
    const stopped = await stopLoftdSlot(onLegacyRoot, identity.remoteDir, false)
    if (stopped !== 'stopped' && stopped !== 'already-exited' && stopped !== 'no-pid') {
      throw new Error(
        `The committed server ${identity.version} could not be stopped on the 1.7 data root (${stopped}).`
      )
    }
  }
  return ensureLoftdSlotServing({ ...onLegacyRoot, userDataDir: loftUserDataDir }, identity)
}
