/** Unknown failures, including older hosts without census support, stay unverifiable and never mean zero live terminals. */
import {
  LOFTD_MANAGED_STOP_FENCE_RUNTIME_CAPABILITY,
  LOFTD_TERMINAL_CENSUS_RUNTIME_CAPABILITY
} from '../../../shared/remote-runtime/protocol/loftd-runtime-capabilities'
import { ELECTRON_REMOTE_RUNTIME_CLIENT_CAPABILITIES } from '../../../shared/remote-runtime/protocol/electron-remote-runtime-client-capabilities'
import type { PairedRuntimeConnection } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import {
  getPreferredPairedRuntimeConnection,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  LOFTD_TERMINAL_CENSUS_METHOD,
  LoftdTerminalCensusSchema,
  type LoftdTerminalCensus,
  UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import { sendRemoteRuntimeRequestOnSocket } from '../../../shared/remote-runtime/requests/remote-runtime-request-socket'
import type { LoftdActivationRecord } from '../activation/loftd-activation-record'
import { ensureLoftdManagedTunnel } from './loftd-managed-tunnel'
import { verifyLoftdManagedServing } from './loftd-managed-serving-verify'
import { advertisesCapability } from '../../../shared/remote-runtime/protocol/loft-wire-names'

export type LoftdTerminalCensusRequestOptions = {
  releaseFinishedAutomationTerminals?: boolean
  /** Close the server's terminal admission this long before counting; 0 reopens it. */
  closeAdmissionForMs?: number
  admissionFenceId?: string
}

/** Wake idle servers behind ensured tunnels; failed wake/tunnel stays unverifiable. */
export async function collectManagedTerminalCensus(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  record: LoftdActivationRecord,
  timeoutMs = 15_000,
  options: LoftdTerminalCensusRequestOptions = {}
): Promise<LoftdTerminalCensus> {
  if (!record.active) {
    return { liveSessions: 0, startedSinceActivation: 0, daemonProtocolVersion: null }
  }
  const activatedAt = record.activatedAt ? Date.parse(record.activatedAt) : Number.NaN
  if (!Number.isFinite(activatedAt) || activatedAt < 0) {
    return UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
  }
  try {
    // Use the tunnel's returned pairing; re-pairing may have retired the caller's token.
    const current = await ensureLoftdManagedTunnel(userDataPath, environment.id)
    // Wake before census, except for reopen: a stopped server has no admission to release.
    if (options.closeAdmissionForMs !== 0) {
      await verifyLoftdManagedServing(userDataPath, environment.id)
    }
    return await requestLoftdTerminalCensus(
      getPreferredPairedRuntimeConnection(current),
      activatedAt,
      timeoutMs,
      options
    )
  } catch {
    return UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
  }
}

export async function requestLoftdTerminalCensus(
  connection: PairedRuntimeConnection,
  activatedAt: number,
  timeoutMs = 15_000,
  options: LoftdTerminalCensusRequestOptions = {}
): Promise<LoftdTerminalCensus> {
  try {
    const response = await sendRemoteRuntimeRequestOnSocket<unknown>(
      connection,
      LOFTD_TERMINAL_CENSUS_METHOD,
      {
        activatedAt,
        ...(options.releaseFinishedAutomationTerminals
          ? { releaseFinishedAutomationTerminals: true }
          : {}),
        // Older servers safely omit both unsupported admission request and reply fields.
        ...(options.closeAdmissionForMs === undefined
          ? {}
          : { closeAdmissionForMs: options.closeAdmissionForMs }),
        ...(options.admissionFenceId ? { admissionFenceId: options.admissionFenceId } : {})
      },
      timeoutMs,
      undefined,
      (status) => {
        if (
          !status.ok ||
          !advertisesCapability(
            status.result.capabilities,
            LOFTD_TERMINAL_CENSUS_RUNTIME_CAPABILITY
          )
        ) {
          throw new Error('This host’s Agent Loft server does not report a terminal census.')
        }
        if (
          options.admissionFenceId &&
          !advertisesCapability(
            status.result.capabilities,
            LOFTD_MANAGED_STOP_FENCE_RUNTIME_CAPABILITY
          )
        ) {
          throw new Error(
            'This host’s Agent Loft server does not support a managed stop admission fence.'
          )
        }
      },
      undefined,
      ELECTRON_REMOTE_RUNTIME_CLIENT_CAPABILITIES,
      undefined,
      undefined
    )
    return response.ok
      ? { ...LoftdTerminalCensusSchema.parse(response.result), answered: true }
      : UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
  } catch {
    return UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
  }
}
