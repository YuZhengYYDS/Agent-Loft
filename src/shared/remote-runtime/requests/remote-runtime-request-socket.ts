import {
  refuseRelayOnlyHostWithoutLink,
  remoteRuntimeOneLinkFor,
  sendRemoteRuntimeRequestOnOneLink
} from '../control/remote-runtime-one-link'
import type { PairedRuntimeConnection } from '../pairing/paired-runtime-connection'
import type { RuntimeCapability } from '../protocol/protocol-version'
import {
  hostUsesLoftWireNames,
  type RemoteRuntimeClientHandshake
} from '../remote-runtime-client-framing'
import type {
  RuntimeOrchestrationEnvelope,
  RuntimeRequestGuard,
  RuntimeRequestPreparation,
  RuntimeRequestSelection,
  RuntimeRpcResponse
} from '../rpc/runtime-rpc-envelope'
import type { RuntimeStatus } from '../session-graph/runtime-session-contracts'
import { sendRemoteRuntimeRequestOnOwnSocket } from './remote-runtime-request-own-socket'
import {
  currentWireResponse,
  hasLegacyWireMethod,
  hasLegacyWireParams,
  rpcMethodForPeer,
  rpcParamsForPeer,
  statusCapabilities
} from '../protocol/loft-wire-names'

// A renamed method, or params naming a journal item, wait for the host's status, which says whether
// it still serves the 1.7.x names.
function withWireMethodSelection(
  method: string,
  params: unknown,
  selection: RuntimeRequestSelection | undefined,
  peerKnownToUseLoftWireNames: boolean
): RuntimeRequestSelection | undefined {
  // The host's last status advertised 1.8.0 names: no status wait, no walk of the params.
  if (peerKnownToUseLoftWireNames) {
    return selection
  }
  const renamedMethod = hasLegacyWireMethod(method)
  if (!renamedMethod && !hasLegacyWireParams(params, method)) {
    return selection
  }
  const paramsForStatus = selection ? selection.paramsForStatus : () => params
  return {
    paramsForStatus: (status) =>
      rpcParamsForPeer(paramsForStatus(status), statusCapabilities(status), method),
    ...(renamedMethod
      ? { methodForStatus: (status) => rpcMethodForPeer(method, statusCapabilities(status)) }
      : {}),
    ...(selection?.onDispatch ? { onDispatch: selection.onDispatch } : {})
  }
}

/**
 * One call to a paired runtime. A host on one link (remote-runtime-one-link.ts) takes it there;
 * any other host gets a socket of its own for it.
 */
export async function sendRemoteRuntimeRequestOnSocket<TResult>(
  connection: PairedRuntimeConnection,
  method: string,
  params: unknown,
  timeoutMs: number,
  envelope?: RuntimeOrchestrationEnvelope,
  validateStatus?: (response: RuntimeRpcResponse<RuntimeStatus>) => void,
  signal?: AbortSignal,
  clientCapabilities: readonly RuntimeCapability[] = [],
  requestSelection?: RuntimeRequestSelection,
  prepareRequest?: RuntimeRequestPreparation,
  // Internal: the framing fallback's legacy status check on a latched host uses exactly this dial.
  latchedHostCheck?: RemoteRuntimeClientHandshake,
  prepareGuard?: RuntimeRequestGuard,
  /** Replaces timeoutMs once the host authenticates, so only a reachable host gets a long reply wait. */
  responseTimeoutMs?: number
): Promise<RuntimeRpcResponse<TResult>> {
  // A relayed call is answered by the machine's own host, whose version its status does not tell.
  const peerUsesLoftWireNames = (): boolean =>
    !envelope?.executionHost && hostUsesLoftWireNames(connection.hostPublicKeyB64)
  const selection = withWireMethodSelection(
    method,
    params,
    requestSelection,
    peerUsesLoftWireNames()
  )
  // The method is chosen from the status reply, so a renamed one always asks for it.
  const statusCheck = validateStatus ?? (selection?.methodForStatus ? () => {} : undefined)
  const oneLink = latchedHostCheck ? null : remoteRuntimeOneLinkFor(connection)
  if (oneLink) {
    signal?.throwIfAborted()
    return currentWireResponse(
      await sendRemoteRuntimeRequestOnOneLink<TResult>(oneLink, {
        method,
        params,
        timeoutMs,
        envelope,
        validateStatus: statusCheck,
        signal,
        requestSelection: selection,
        prepareRequest,
        prepareGuard,
        responseTimeoutMs
      }),
      method,
      peerUsesLoftWireNames()
    )
  }
  refuseRelayOnlyHostWithoutLink(connection)
  return currentWireResponse(
    await sendRemoteRuntimeRequestOnOwnSocket<TResult>(
      connection,
      method,
      params,
      timeoutMs,
      envelope,
      statusCheck,
      signal,
      clientCapabilities,
      selection,
      prepareRequest,
      latchedHostCheck,
      prepareGuard,
      responseTimeoutMs
    ),
    method,
    peerUsesLoftWireNames()
  )
}
