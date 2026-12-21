import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { WslLoftdHostTarget } from '../../wsl/loftd/wsl-loftd-host-target'
import type { RemoteInstallTransport } from './remote-install-transport'
import type { LoftdLaunchDetach } from './loftd-remote-launch'

/** Host target for in-place local Linux loftd management without SSH or WSL. */
export type LocalLoftdHostTarget = {
  readonly kind: 'local'
  readonly id: string
  readonly label: string
}

/** Only id/label have the same meaning across host kinds. */
export type LoftdHostTarget = SshTarget | WslLoftdHostTarget | LocalLoftdHostTarget

export function isWslLoftdHostTarget(target: LoftdHostTarget): target is WslLoftdHostTarget {
  return 'kind' in target && target.kind === 'wsl'
}

export function isLocalLoftdHostTarget(target: LoftdHostTarget): target is LocalLoftdHostTarget {
  return 'kind' in target && target.kind === 'local'
}

export type LoftdHostTransport = RemoteInstallTransport & {
  readonly cleanupTransport?: LoftdHostTransport
  getTarget(): LoftdHostTarget
  /** Absent on SSH, which detaches with nohup. */
  readonly loftdLaunchDetach?: LoftdLaunchDetach
  /** Pass client-only host facts at launch; SSH adds none. */
  readonly loftdLaunchEnv?: (
    launch: LoftdLaunchEnvRequest
  ) => Promise<readonly LoftdLaunchEnvEntry[]>
  /** The same host with `signal` also cancelling every command; its cleanup transport stays uncancelled. */
  readonly withOperationSignal?: (signal: AbortSignal) => LoftdHostTransport
  /** POSIX transport whose every host command first runs the fence statement. */
  readonly withCommandFence?: (fence: string) => LoftdHostTransport
}

/** The slot being launched; entries only its own build understands must check the version. */
export type LoftdLaunchEnvRequest = { readonly fullVersion: string }

/** `keep-existing` applies the value only when the launching shell has none, so a user's own setting wins. */
export type LoftdLaunchEnvEntry = readonly [name: string, value: string, mode?: 'keep-existing']
