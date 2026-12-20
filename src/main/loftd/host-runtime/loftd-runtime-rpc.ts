import { LoftRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import type { LoftRuntimeService } from '../../runtime/loft-runtime'
import type { LoftdOptions } from '../serve-startup/loftd-start-contract'
import { loftdCandidateUncommitted } from '../host-lifecycle/loftd-supervisor-channel'
import { resolveLoftdWebClientRoot } from '../serve-startup/loftd-command-arguments'
import {
  clearDesktopRuntimeFallbackPort,
  loftdWsPortOptions
} from '../serve-startup/loftd-ws-port-policy'

export function createLoftdRuntimeRpcServer(
  runtime: LoftRuntimeService,
  userDataPath: string,
  options: LoftdOptions,
  bindHost: string,
  onRemoteRuntimeClientReady?: () => void
): LoftRuntimeRpcServer {
  clearDesktopRuntimeFallbackPort(userDataPath)
  return new LoftRuntimeRpcServer({
    runtime,
    userDataPath,
    enableWebSocket: true,
    fenceUntilCommitted: loftdCandidateUncommitted(),
    // Pin operator exposure across restarts; pairing must not silently widen a loopback bind.
    pinnedBindHost: bindHost,
    onRemoteRuntimeClientReady: onRemoteRuntimeClientReady && {
      notify: onRemoteRuntimeClientReady,
      includeForwardedPairings: Boolean(options.pairingAddress)
    },
    serveNetworkSources: {
      allowPublic: options.allowPublic === true,
      refusePublic: options.refusePublic === true,
      pairingAddress: options.pairingAddress ?? null
    },
    webClientRoot: resolveLoftdWebClientRoot(options.webClientRoot),
    ...loftdWsPortOptions(options.port)
  })
}
