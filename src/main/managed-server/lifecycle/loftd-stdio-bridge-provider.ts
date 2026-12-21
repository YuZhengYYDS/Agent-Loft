// Lost channels drop their sockets but keep the listener; tunnel reconnect logic owns recovery.
import { LoftdStdioBridgeUnavailableError } from '../../loftd/diagnostics/loftd-host-unavailable'
import type { LoftdHostTransport } from '../install/loftd-host-transport'
import {
  checkLoftdStdioBridge,
  openLoftdStdioBridgeChannel,
  resolveLoftdStdioBridge,
  type LoftdStdioBridge
} from './loftd-stdio-bridge'
import { listenLoftdStdioBridge } from './loftd-stdio-bridge-listener'

import type { RemoteCommandChannel } from '../install/remote-install-transport'
import type { SshConnection } from '../../ssh/connection/ssh-connection'
import type {
  PortForwardStartOptions,
  SshPortForwardProvider,
  StartedPortForward
} from '../../ssh/port-forwarding/ssh-port-forward-provider'

export type LoftdStdioBridgeDependencies = {
  resolveBridge: (conn: LoftdHostTransport, port: number) => Promise<LoftdStdioBridge>
  checkBridge: (conn: LoftdHostTransport, bridge: LoftdStdioBridge) => Promise<unknown>
  openChannel: (conn: LoftdHostTransport, bridge: LoftdStdioBridge) => Promise<RemoteCommandChannel>
}

export const LOFTD_STDIO_BRIDGE_DEPENDENCIES: LoftdStdioBridgeDependencies = {
  resolveBridge: resolveLoftdStdioBridge,
  checkBridge: checkLoftdStdioBridge,
  openChannel: openLoftdStdioBridgeChannel
}

export class LoftdStdioBridgePortForwardProvider implements SshPortForwardProvider {
  constructor(
    private readonly dependencies: LoftdStdioBridgeDependencies = LOFTD_STDIO_BRIDGE_DEPENDENCIES
  ) {}

  canHandle(conn: SshConnection): boolean {
    return conn.getClient() !== null || conn.usesSystemSshTransport()
  }

  start(conn: SshConnection, options: PortForwardStartOptions): Promise<StartedPortForward> {
    return startLoftdStdioBridge(conn, options, this.dependencies)
  }
}

export async function startLoftdStdioBridge(
  host: LoftdHostTransport,
  options: PortForwardStartOptions,
  deps: LoftdStdioBridgeDependencies,
  maxChannels?: number
): Promise<StartedPortForward> {
  let bridge: Promise<LoftdStdioBridge> | null = null
  // Retry failed bridge resolution on the next socket.
  const resolveBridge = (): Promise<LoftdStdioBridge> => {
    bridge ??= deps.resolveBridge(host, options.remotePort).catch((error: unknown) => {
      bridge = null
      throw error
    })
    return bridge
  }
  try {
    await deps.checkBridge(host, await resolveBridge())
  } catch (error) {
    if (error instanceof LoftdStdioBridgeUnavailableError) {
      throw error
    }
    // Lost contact does not prove bridge absence; let new sockets resolve it again.
    console.warn('[ssh] Agent Loft stdio bridge check was unverifiable:', error)
  }
  return listenLoftdStdioBridge(
    options,
    async () => {
      const resolved = await resolveBridge()
      return { channel: await deps.openChannel(host, resolved), mode: resolved.mode }
    },
    maxChannels
  )
}
