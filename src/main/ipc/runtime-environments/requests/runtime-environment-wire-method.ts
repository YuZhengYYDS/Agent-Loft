import {
  currentWireResponse,
  hasLegacyWireMethod,
  rpcMethodForPeer
} from '../../../../shared/remote-runtime/protocol/loft-wire-names'
import { getPreferredPairedRuntimeConnection } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { resolveEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { parseRelayedWslHostEnvironmentId } from '../../../../shared/remote-runtime/relay/relayed-wsl-host-id'
import { hostUsesLoftWireNames } from '../../../../shared/remote-runtime/remote-runtime-client-framing'
import type * as Rpc from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import { getRuntimeEnvironmentStatus } from '../status/runtime-environment-status-probe'

/** The name a renamed method has on this host: a 1.7.x host still serves the old one (M7). */
export async function runtimeEnvironmentWireMethod(
  userDataPath: string,
  selector: string,
  method: string,
  timeoutMs?: number
): Promise<string> {
  if (!hasLegacyWireMethod(method)) {
    return method
  }
  try {
    // Observe only: choosing a name must not wake or reconnect a host the call itself would not.
    const status = await getRuntimeEnvironmentStatus(userDataPath, selector, timeoutMs, {
      observeOnly: true
    })
    return status.ok ? rpcMethodForPeer(method, status.result.capabilities) : method
  } catch {
    // Unread status: the 1.8.0 name, and the call reports the host as any other call would.
    return method
  }
}

/** A host's reply in 1.8.0 names; walked only when the host has not advertised them (M7). */
export async function runtimeEnvironmentWireResponse(
  userDataPath: string,
  selector: string,
  envelope: Rpc.RuntimeOrchestrationEnvelope | undefined,
  response: Rpc.RuntimeRpcResponse<unknown>
): Promise<Rpc.RuntimeRpcResponse<unknown>> {
  // A relayed host answers through its machine's socket: that machine's status does not tell its version.
  if (envelope?.executionHost || parseRelayedWslHostEnvironmentId(selector)) {
    return currentWireResponse(response)
  }
  let peerUsesLoftWireNames = false
  try {
    const environment = await resolveEnvironment(userDataPath, selector)
    peerUsesLoftWireNames = hostUsesLoftWireNames(
      getPreferredPairedRuntimeConnection(environment).hostPublicKeyB64
    )
  } catch {
    // Removed while the call ran: read the reply for old names.
  }
  return currentWireResponse(response, undefined, peerUsesLoftWireNames)
}
