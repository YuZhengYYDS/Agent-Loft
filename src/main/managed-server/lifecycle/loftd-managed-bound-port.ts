// Preferred ports may belong to other runtimes; tunnel to the active slot's published bound port.
import {
  getRuntimeSshAccess,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { ServeReadiness } from '../../server/serve-readiness'
import { managedLoftdInstallDir } from './loftd-managed-runtime-context'
import { resolveLoftdRemoteContext } from '../install/loftd-remote-context'
import {
  parseLoftdReadinessWaitOutput,
  readLoftdReadinessNowCommand
} from '../install/loftd-remote-readiness-wait'
import {
  execLoftdRemote,
  type LoftdRemoteExecTarget
} from '../install/loftd-remote-runtime-control'
import type { LoftdHostTarget, LoftdHostTransport } from '../install/loftd-host-transport'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'

export type LoftdTunnelPortInput = {
  environment: KnownRuntimeEnvironment
  target: SshTarget
  connection: LoftdHostTransport
}

export function loftdBoundPort(readiness: Pick<ServeReadiness, 'boundEndpoint'>): number | null {
  if (!readiness.boundEndpoint) {
    return null
  }
  try {
    const port = Number(new URL(readiness.boundEndpoint).port)
    return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : null
  } catch {
    return null
  }
}

async function readManagedLoftdSlotReadiness(
  target: LoftdRemoteExecTarget & { remoteInstallDir: string }
): Promise<ServeReadiness | null> {
  const parsed = parseLoftdReadinessWaitOutput(
    target.host,
    await execLoftdRemote(
      target,
      readLoftdReadinessNowCommand(target.host, target.remoteInstallDir)
    )
  )
  return parsed.state === 'ready' ? parsed.readiness : null
}

export async function readActiveManagedLoftdReadiness(input: {
  target: LoftdHostTarget
  connection: LoftdHostTransport
}): Promise<ServeReadiness | null> {
  const context = await resolveLoftdRemoteContext(input.target, input.connection)
  const active = context.activationRecord.active
  if (!active) {
    return null
  }
  return readManagedLoftdSlotReadiness({
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    hostLayout: context.hostLayout,
    remoteInstallDir: managedLoftdInstallDir(context, active)
  })
}

async function readActiveSlotBoundPort(input: LoftdTunnelPortInput): Promise<number | null> {
  if (!input.environment.loftdDeployment) {
    return null
  }
  const readiness = await readActiveManagedLoftdReadiness(input)
  return readiness ? loftdBoundPort(readiness) : null
}

export async function resolveManagedLoftdTunnelPort(input: LoftdTunnelPortInput): Promise<number> {
  const access = getRuntimeSshAccess(input.environment)
  if (!access) {
    throw new Error('Managed orcad environment is missing its SSH tunnel dependency.')
  }
  try {
    return (await readActiveSlotBoundPort(input)) ?? access.remotePort
  } catch (error) {
    // Post-forward identity validation still detects a wrong server when falling back.
    console.warn(
      '[ssh] Could not read the managed Agent Loft server port; trying the preferred one:',
      error
    )
    return access.remotePort
  }
}

/** Missing or unreadable published ports never justify moving an existing tunnel. */
export async function readManagedLoftdPublishedPort(
  input: LoftdTunnelPortInput
): Promise<number | null> {
  try {
    return await readActiveSlotBoundPort(input)
  } catch {
    return null
  }
}

/** The server key the active slot offers to new pairings; null when unpublished or unreadable. */
export async function readManagedLoftdPublishedKey(
  input: LoftdTunnelPortInput
): Promise<string | null> {
  if (!input.environment.loftdDeployment) {
    return null
  }
  try {
    const readiness = await readActiveManagedLoftdReadiness(input)
    return readiness?.pairing.available
      ? (parsePairingCode(readiness.pairing.url)?.publicKeyB64 ?? null)
      : null
  } catch {
    return null
  }
}
