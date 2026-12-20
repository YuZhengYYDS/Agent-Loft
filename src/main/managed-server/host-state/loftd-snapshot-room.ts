/** Check snapshot room before stopping a serving incumbent (#30491). */
import { orcadRemoteBaseDir } from '../install/loftd-remote-windows-node'
import { execOrcadRemoteOr } from '../install/loftd-remote-runtime-control'
import {
  ORCAD_STATE_SNAPSHOT_DIR,
  type OrcadActivationRecord
} from '../activation/loftd-activation-record'
import {
  orcadSnapshotShortfallKb,
  orcadSnapshotShortfallMessage,
  orcadSnapshotSpaceCommand,
  parseOrcadSnapshotSpace
} from './loftd-state-snapshot-space'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import type { OrcadSlotOptions } from '../activation/loftd-recovery-slot'

export const ORCAD_SNAPSHOT_SPACE_INSUFFICIENT_CODE = 'orcad_snapshot_space_insufficient'

export function orcadSnapshotsRoot(options: Pick<OrcadSlotOptions, 'host' | 'remoteHome'>): string {
  return joinRemotePath(
    options.host,
    orcadRemoteBaseDir(options.host, options.remoteHome),
    ORCAD_STATE_SNAPSHOT_DIR
  )
}

/** Unknown room proceeds to authoritative capture; return a refusal only for proven insufficient space. */
export async function orcadSnapshotRoomRefusal(
  options: OrcadSlotOptions,
  record: OrcadActivationRecord,
  fullVersion: string
): Promise<string | null> {
  const baseDir = orcadRemoteBaseDir(options.host, options.remoteHome)
  const command = orcadSnapshotSpaceCommand(
    options.host,
    options.userDataDir,
    orcadSnapshotsRoot(options),
    baseDir,
    record.snapshot ? [record.snapshot.dirName] : []
  )
  if (!command) {
    return null
  }
  const space = parseOrcadSnapshotSpace(await measureRoom(options, command))
  const shortfall = orcadSnapshotShortfallKb(space)
  return space && shortfall !== null
    ? orcadSnapshotShortfallMessage(space, shortfall, {
        userDataDir: options.userDataDir,
        baseDir,
        fullVersion,
        active: record.active
      })
    : null
}

async function measureRoom(options: OrcadSlotOptions, command: string): Promise<string> {
  try {
    return await execOrcadRemoteOr(options, command)
  } catch (error) {
    // Unconfirmed read-only cleanup leaves room unknown; capture decides, unless caller cancelled.
    if (isUnconfirmedSshCommandTermination(error) && !options.signal?.aborted) {
      return ''
    }
    throw error
  }
}
