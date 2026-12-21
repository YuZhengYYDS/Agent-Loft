// Kept apart from the crossing planner: recovery runs in the CLI, which must not pull in the deploy graph.
import type { ServeReadiness } from '../../server/serve-readiness'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  execLoftdRemote,
  type LoftdRemoteExecTarget
} from '../install/loftd-remote-runtime-control'
import {
  ensureLoftdSlotServing,
  resolveLoftdSlotIdentity,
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
  loftUserDataDir: string,
  snapshotDir: string | null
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
  const readiness = await ensureLoftdSlotServing(
    { ...onLegacyRoot, userDataDir: loftUserDataDir },
    identity
  )
  if (snapshotDir) {
    await pruneCommittedCrossingSnapshot(onLegacyRoot, snapshotDir)
  }
  return readiness
}

/**
 * Serves a committed version: a committed move from its new root. Told not to launch, a committed
 * move still drops its snapshot, which the prune keeps while the 1.7.x root is a folder.
 */
export async function serveCommittedLoftdVersion(
  options: LoftdSlotOptions & { skipIncumbentLaunch?: boolean },
  version: string,
  move: { userDataDir: string; snapshotDir: string | null } | null
): Promise<ServeReadiness | null> {
  if (options.skipIncumbentLaunch) {
    if (move?.snapshotDir) {
      await pruneCommittedCrossingSnapshot(options, move.snapshotDir)
    }
    return null
  }
  const identity = await resolveLoftdSlotIdentity(options, version)
  return move
    ? serveCommittedCrossing(options, identity, move.userDataDir, move.snapshotDir)
    : ensureLoftdSlotServing(options, identity)
}

/**
 * The move's snapshot is a full copy of the 1.7.x root, sealed credentials included, and no record
 * names it. Drop it once the new server serves and the old root is no longer a folder: moved.
 */
export async function pruneCommittedCrossingSnapshot(
  onLegacyRoot: LoftdRemoteExecTarget & { userDataDir: string },
  snapshotDir: string
): Promise<void> {
  const root = quotePosixShell(onLegacyRoot.userDataDir)
  await execLoftdRemote(
    onLegacyRoot,
    `if [ ! -d ${root} ] || [ -L ${root} ]; then rm -rf ${quotePosixShell(snapshotDir)}; fi`
  ).catch((error: unknown) => {
    console.warn(`[loftd] the committed move's snapshot was kept: ${String(error)}`)
  })
}
