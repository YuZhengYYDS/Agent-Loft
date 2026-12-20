import { OrcaRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import type { OrcaRuntimeService } from '../../runtime/loft-runtime'
import type { OrcadOptions } from '../serve-startup/loftd-start-contract'
import { orcadCandidateUncommitted } from '../host-lifecycle/loftd-supervisor-channel'
import { resolveOrcadWebClientRoot } from '../serve-startup/loftd-command-arguments'
import {
  clearDesktopRuntimeFallbackPort,
  orcadWsPortOptions
} from '../serve-startup/loftd-ws-port-policy'

export function createOrcadRuntimeRpcServer(
  runtime: OrcaRuntimeService,
  userDataPath: string,
  options: OrcadOptions,
  bindHost: string,
  onRemoteRuntimeClientReady?: () => void
): OrcaRuntimeRpcServer {
  clearDesktopRuntimeFallbackPort(userDataPath)
  return new OrcaRuntimeRpcServer({
    runtime,
    userDataPath,
    enableWebSocket: true,
    fenceUntilCommitted: orcadCandidateUncommitted(),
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
    webClientRoot: resolveOrcadWebClientRoot(options.webClientRoot),
    ...orcadWsPortOptions(options.port)
  })
}
