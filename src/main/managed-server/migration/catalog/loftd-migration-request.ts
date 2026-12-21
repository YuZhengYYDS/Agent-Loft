import { AUTOMATION_EXTRA_AGENT_ARGS_RUNTIME_CAPABILITY } from '../../../../shared/automations/automation-runtime-capabilities'
import { pairedRuntimeConnectionFromOffer } from '../../../../shared/remote-runtime/pairing/paired-runtime-connection'
import type { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import { ELECTRON_REMOTE_RUNTIME_CLIENT_CAPABILITIES } from '../../../../shared/remote-runtime/protocol/electron-remote-runtime-client-capabilities'
import { LOFTD_MIGRATION_CATALOG_RUNTIME_CAPABILITY } from '../../../../shared/remote-runtime/protocol/loftd-runtime-capabilities'
import { sendRemoteRuntimeRequestOnSocket } from '../../../../shared/remote-runtime/requests/remote-runtime-request-socket'
import type { RuntimeRpcResponse } from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import { advertisesCapability } from '../../../../shared/remote-runtime/protocol/loft-wire-names'

/** Missing capability/method is definite refusal; other failures require catalog re-read because a lost reply may hide staged state. */
export const LOFTD_MIGRATION_DESTINATION_UNSUPPORTED = 'loftd_migration_destination_unsupported'

/** Refuse older destinations that would silently strip extra agent arguments. */
export const LOFTD_MIGRATION_DESTINATION_EXTRA_AGENT_ARGS_UNSUPPORTED =
  'loftd_migration_destination_extra_agent_args_unsupported:Update Agent Loft on this host to use extra arguments.'

/** Unsupported source kinds are refused before any staging request. */
export const LOFTD_MIGRATION_DESTINATION_SOURCE_KIND_UNSUPPORTED =
  'loftd_migration_destination_source_kind_unsupported:Update Agent Loft on this host to move this project to it.'

export type CatalogRequestOptions = {
  signal?: AbortSignal
  timeoutMs?: number
  expectedRuntimeId?: string
}

export async function sendSupportedMigrationRequest(
  pairing: NonNullable<ReturnType<typeof parsePairingCode>>,
  method: string,
  params: unknown,
  options: CatalogRequestOptions,
  requiresExtraAgentArgs = false,
  requiredSourceCapability: string | null = null,
  assertCapabilities: (capabilities: readonly string[]) => void = () => {}
): Promise<RuntimeRpcResponse<unknown>> {
  const pairingConnection = pairedRuntimeConnectionFromOffer(pairing)
  const requestTimeoutMs = options.timeoutMs ?? 15_000
  const requestSignal = options.signal
  const response = await sendRemoteRuntimeRequestOnSocket<unknown>(
    pairingConnection,
    method,
    params,
    requestTimeoutMs,
    undefined,
    (status) => {
      if (!status.ok) {
        throw new Error(`loftd_migration_status_failed:${status.error.message}`)
      }
      if (
        options.expectedRuntimeId !== undefined &&
        status._meta?.runtimeId !== options.expectedRuntimeId
      ) {
        throw new Error('loftd_migration_destination_runtime_mismatch')
      }
      if (
        !advertisesCapability(
          status.result.capabilities,
          LOFTD_MIGRATION_CATALOG_RUNTIME_CAPABILITY
        )
      ) {
        throw new Error(LOFTD_MIGRATION_DESTINATION_UNSUPPORTED)
      }
      if (
        requiresExtraAgentArgs &&
        !status.result.capabilities?.includes(AUTOMATION_EXTRA_AGENT_ARGS_RUNTIME_CAPABILITY)
      ) {
        throw new Error(LOFTD_MIGRATION_DESTINATION_EXTRA_AGENT_ARGS_UNSUPPORTED)
      }
      if (
        requiredSourceCapability !== null &&
        !advertisesCapability(status.result.capabilities, requiredSourceCapability)
      ) {
        throw new Error(LOFTD_MIGRATION_DESTINATION_SOURCE_KIND_UNSUPPORTED)
      }
      assertCapabilities(status.result.capabilities ?? [])
    },
    requestSignal,
    ELECTRON_REMOTE_RUNTIME_CLIENT_CAPABILITIES,
    undefined,
    undefined
  )
  if (!response.ok && response.error.code === 'method_not_found') {
    throw new Error(LOFTD_MIGRATION_DESTINATION_UNSUPPORTED)
  }
  if (
    options.expectedRuntimeId !== undefined &&
    response._meta?.runtimeId !== options.expectedRuntimeId
  ) {
    throw new Error('loftd_migration_destination_runtime_mismatch')
  }
  return response
}
