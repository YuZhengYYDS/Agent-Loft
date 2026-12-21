/** Check snapshot room before stopping a serving incumbent (#30491). */
import { loftdRemoteBaseDir } from '../install/loftd-remote-windows-node'
import { execLoftdRemoteOr } from '../install/loftd-remote-runtime-control'
import type { LoftdActivationRecord } from '../activation/loftd-activation-record'
import { loftdHostLayoutNames } from '../install/loftd-host-layout'
import {
  loftdSnapshotShortfallKb,
  loftdSnapshotShortfallMessage,
  loftdSnapshotSpaceCommand,
  parseLoftdSnapshotSpace
} from './loftd-state-snapshot-space'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import type { LoftdSlotOptions } from '../activation/loftd-recovery-slot'

export const LOFTD_SNAPSHOT_SPACE_INSUFFICIENT_CODE = 'loftd_snapshot_space_insufficient'

export function loftdSnapshotsRoot(
  options: Pick<LoftdSlotOptions, 'host' | 'remoteHome' | 'hostLayout'>
): string {
  return joinRemotePath(
    options.host,
    loftdRemoteBaseDir(options.host, options.remoteHome, options.hostLayout),
    loftdHostLayoutNames(options.hostLayout).stateSnapshots
  )
}

/** Unknown room proceeds to authoritative capture, except for a whole root; refuse proven insufficient space. */
export async function loftdSnapshotRoomRefusal(
  options: LoftdSlotOptions,
  record: LoftdActivationRecord,
  fullVersion: string,
  scope: 'members' | 'data-root' = 'members'
): Promise<string | null> {
  const baseDir = loftdRemoteBaseDir(options.host, options.remoteHome, options.hostLayout)
  const command = loftdSnapshotSpaceCommand(
    options.host,
    options.userDataDir,
    loftdSnapshotsRoot(options),
    baseDir,
    record.snapshot ? [record.snapshot.dirName] : [],
    scope
  )
  if (!command) {
    return null
  }
  const space = parseLoftdSnapshotSpace(await measureRoom(options, command))
  if (!space && scope === 'data-root') {
    // Capture would stop 1.7.x first, then copy a root of unknown size under a long deadline.
    return (
      `The size of ${options.userDataDir} could not be measured in time, so Agent Loft 1.8 did ` +
      `not start moving it to ${fullVersion}. Nothing was stopped. Reconnect to try again.`
    )
  }
  const shortfall = loftdSnapshotShortfallKb(space, scope)
  return space && shortfall !== null
    ? loftdSnapshotShortfallMessage(space, shortfall, {
        userDataDir: options.userDataDir,
        baseDir,
        fullVersion,
        active: record.active
      })
    : null
}

async function measureRoom(options: LoftdSlotOptions, command: string): Promise<string> {
  try {
    return await execLoftdRemoteOr(options, command)
  } catch (error) {
    // Unconfirmed read-only cleanup leaves room unknown; capture decides, unless caller cancelled.
    if (isUnconfirmedSshCommandTermination(error) && !options.signal?.aborted) {
      return ''
    }
    throw error
  }
}
