import type { LOFT_LOFTD_LIFECYCLE_NAMES } from '../../../shared/loft-persisted-names'
import process from 'node:process'
import { profileStateAccessMachineIdentity } from '../../persistence/profile-state/access/profile-state-access-identity'
import { readLoftdProcessIncarnation } from './loftd-process-start-time'
import { LoftdInstanceLockError } from './loftd-data-root-privacy'
import { loftdCloneMachineHint, loftdPeerIsLiveCloneMachine } from './loftd-lock-clone-machine'
import {
  loftdStaleLockReclaimCommand,
  type LoftdReclaimHintRuntime
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-stale-lock-reclaim'

/** Match machine identity, then legacy boot identity; identity-less records require local-only storage. */
export function loftdLockHolderLocality(
  holder: LoftdPeerMachine,
  self: LoftdPeerMachine,
  dataRootIsOnLocalDisk: () => boolean,
  platform: NodeJS.Platform = process.platform
): 'local' | 'foreign' | 'unknown' {
  if (holder.machineIdentity && self.machineIdentity) {
    if (holder.machineIdentity !== self.machineIdentity) {
      return 'foreign'
    }
    return loftdPeerIsLiveCloneMachine(holder, self, dataRootIsOnLocalDisk, platform)
      ? 'unknown'
      : 'local'
  }
  if (holder.bootId && holder.bootId === self.bootId) {
    return 'local'
  }
  return dataRootIsOnLocalDisk() ? 'local' : 'unknown'
}

export type LoftdPeerMachine = {
  machineIdentity?: string
  bootId?: string
  /** Latest of the record's own timestamp and its heartbeat mtime. */
  writtenAtMs?: number
  bootStartedAtMs?: number
  nowMs?: number
}

export function currentLoftdPeerMachine(): LoftdPeerMachine {
  const machineIdentity = profileStateAccessMachineIdentity()
  const bootId = readLoftdProcessIncarnation(process.pid)?.bootId
  return { ...(machineIdentity ? { machineIdentity } : {}), ...(bootId ? { bootId } : {}) }
}

/** PIDs require a provable machine and boot match; unknown peers are never assumed exited. */
export function loftdPeerPidIsJudgeableHere(
  peer: LoftdPeerMachine,
  self: LoftdPeerMachine,
  dataRootIsOnLocalDisk: () => boolean
): boolean {
  if (peer.bootId && self.bootId && peer.bootId !== self.bootId) {
    return false
  }
  return loftdLockHolderLocality(peer, self, dataRootIsOnLocalDisk) === 'local'
}

export function loftdLockHolderUnverifiableError(lock: {
  holder: string
  foreign: boolean
  /** The holder runs on another machine that reports this machine-id. */
  cloneMachine?: { role: typeof LOFT_LOFTD_LIFECYCLE_NAMES.lockRole | 'desktop' }
  dataRoot: string
  lockPath: string
  /** Managed hosts may lack launchers on PATH, so name this runtime/entry in reclaim hints. */
  hintRuntime: LoftdReclaimHintRuntime | null
}): LoftdInstanceLockError {
  const command = loftdStaleLockReclaimCommand(lock.dataRoot, lock.hintRuntime)
  const reclaim =
    process.platform === 'linux'
      ? `run \`${command}\` on the machine it ran on to check and clear it, or `
      : ''
  const cloneHint = lock.cloneMachine ? ` ${loftdCloneMachineHint(lock.cloneMachine.role)}` : ''
  return new LoftdInstanceLockError(
    'loftd_instance_lock_holder_unverifiable',
    `${lock.holder} holds the data root ${lock.dataRoot}${lock.foreign || lock.cloneMachine ? ' from another machine' : ''}. ` +
      'Agent Loft cannot check from here whether it is still running, because this data root may be ' +
      `shared with other machines. Stop it there. If it is not running anywhere, ${reclaim}` +
      `delete ${lock.lockPath} once you are sure.${cloneHint}`
  )
}
