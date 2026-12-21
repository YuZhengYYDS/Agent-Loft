import type { WslHostDeferredUpdate } from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { LoftdTunnelIdentity } from '../../managed-server/lifecycle/loftd-managed-tunnel-identity'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { LoftdHostTransport } from '../../managed-server/install/loftd-host-transport'
import type { StartedPortForward } from '../../ssh/port-forwarding/ssh-port-forward-provider'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import type { WslLoftdConnectionStatus } from './wsl-loftd-connection-status'
import type { WslLoftdDeployOptions, WslLoftdLaunch } from './wsl-loftd-launch-contract'
import type { WslLoftdHostTarget } from './wsl-loftd-host-target'
import type { WslLoftdPairingRecovery } from './wsl-loftd-pairing-identity'
import type { WslLoftdStdioBridgeOptions } from './wsl-loftd-stdio-bridge'

/** One open bridge to a distro's loftd, as the connection manager publishes it. */
export type WslLoftdConnection = {
  distro: string
  environmentId: string
  /** The loopback port on this machine the pairing offer points at. */
  localPort: number
  /** loftd's port inside the distro. */
  remotePort: number
  fullVersion: string
  /** loftd's pid inside the distro, from its pid file; null when unreadable. */
  pid: number | null
  /** The Linux account loftd runs as; null when the launch couldn't read it. */
  linuxUser: string | null
  /** The distro's default account when it differs from `linuxUser`. */
  defaultLinuxUser: string | null
  /** loftd's pairing code, with its endpoint rewritten to `ws://127.0.0.1:<localPort>`. */
  pairingOffer: string
  /** An app update the incumbent `fullVersion` is waiting to take (live terminals). */
  deferredUpdate: WslHostDeferredUpdate | null
  close(): Promise<void>
}

export type WslLoftdConnectionDependencies = {
  holder?: WslDistroHolder
  getPairingOffer?: (environmentId: string) => PairingOffer | null | Promise<PairingOffer | null>
  /** The bridge port the host's record saved: rebinding it keeps the pairing across app restarts. */
  recordedLocalPort?: (environmentId: string) => number | null | Promise<number | null>
  deployAndLaunch?: (distro: string, options: WslLoftdDeployOptions) => Promise<WslLoftdLaunch>
  createTransport?: (target: WslLoftdHostTarget) => LoftdHostTransport
  listen?: (
    transport: LoftdHostTransport,
    options: WslLoftdStdioBridgeOptions
  ) => Promise<StartedPortForward>
  verifyIdentity?: (pairingOffer: string, readiness: ServeReadiness) => Promise<LoftdTunnelIdentity>
  /** Re-pairs a refused enrolled token; without it a refusal fails the connect. */
  pairingRecovery?: Omit<WslLoftdPairingRecovery, 'environmentId'>
  /** A connection (re)opened, its offer changed, or its status moved; null once it closed. */
  onChange?: (
    distro: string,
    connection: WslLoftdConnection | null,
    status: WslLoftdConnectionStatus
  ) => void
}
