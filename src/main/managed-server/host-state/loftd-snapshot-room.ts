/** Check snapshot room before stopping a serving incumbent (#30491). */
import { loftdRemoteBaseDir } from '../install/loftd-remote-windows-node'
import { execLoftdRemoteOr } from '../install/loftd-remote-runtime-control'
import {
  LOFTD_STATE_SNAPSHOT_DIR,
  type LoftdActivationRecord
} from '../activation/loftd-activation-record'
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

export function loftdSnapshotsRoot(options: Pick<LoftdSlotOptions, 'host' | 'remoteHome'>): string {
  return joinRemotePath(
    options.host,
    loftdRemoteBaseDir(options.host, options.remoteHome),
    LOFTD_STATE_SNAPSHOT_DIR
  )
}

/** Unknown room proceeds to authoritative capture; return a refusal only for proven insufficient space. */
export async function loftdSnapshotRoomRefusal(
  options: LoftdSlotOptions,
  record: LoftdActivationRecord,
  fullVersion: string
): Promise<string | null> {
  const baseDir = loftdRemoteBaseDir(options.host, options.remoteHome)
  const command = loftdSnapshotSpaceCommand(
    options.host,
    options.userDataDir,
    loftdSnapshotsRoot(options),
    baseDir,
    record.snapshot ? [record.snapshot.dirName] : []
  )
  if (!command) {
    return null
  }
  const space = parseLoftdSnapshotSpace(await measureRoom(options, command))
  const shortfall = loftdSnapshotShortfallKb(space)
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
