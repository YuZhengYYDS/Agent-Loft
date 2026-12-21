import {
  currentWireResponse,
  hasLegacyWireMethod,
  hasLegacyWireParams,
  rpcMethodForPeer,
  rpcParamsForPeer
} from '../../../../shared/remote-runtime/protocol/loft-wire-names'
import { getPreferredPairedRuntimeConnection } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { resolveEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { parseRelayedWslHostEnvironmentId } from '../../../../shared/remote-runtime/relay/relayed-wsl-host-id'
import { hostUsesLoftWireNames } from '../../../../shared/remote-runtime/remote-runtime-client-framing'
import type * as Rpc from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import { getRuntimeEnvironmentStatus } from '../status/runtime-environment-status-probe'

/**
 * The method and params as this host names them: a 1.7.x host still serves renamed methods by their
 * old names (M7) and knows journal items by their old ids (M5b).
 */
export async function runtimeEnvironmentWireRequest(
  userDataPath: string,
  selector: string,
  method: string,
  params: unknown,
  timeoutMs?: number
): Promise<{ method: string; params: unknown }> {
  if (!hasLegacyWireMethod(method) && !hasLegacyWireParams(params)) {
    return { method, params }
  }
  try {
    // Observe only: choosing a name must not wake or reconnect a host the call itself would not.
    const status = await getRuntimeEnvironmentStatus(userDataPath, selector, timeoutMs, {
      observeOnly: true
    })
    return status.ok
      ? {
          method: rpcMethodForPeer(method, status.result.capabilities),
          params: rpcParamsForPeer(params, status.result.capabilities)
        }
      : { method, params }
  } catch {
    // Unread status: the 1.8.0 names, and the call reports the host as any other call would.
    return { method, params }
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
