import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  isLoftdUncountedTerminalsDeferral,
  LOFTD_UPDATE_TERMINALS_RUNNING_CODE
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import {
  getLoftdSshDeployment,
  type KnownRuntimeEnvironment,
  type LoftdSshDeploymentLink
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { getManagedLoftdFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-loftd-ssh-owner'
import type { ServeReadiness } from '../../server/serve-readiness'
import { computeLocalLoftdBuildHash } from '../install/loftd-local-build-hash'

import type { LoftdHostTarget } from '../install/loftd-host-transport'
import type { LoftdActivationRecord } from '../activation/loftd-activation-record'
import {
  admitConfirmedIncumbent,
  admitLoftdRecordForIntent,
  type LoftdUpdateIntent
} from './loftd-managed-update-decision'
import {
  type LoftdTerminalCensus,
  UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import { probeActiveLoftdReadiness } from '../activation/loftd-active-readiness'
import {
  loftdContextLayout,
  resolveLoftdRemoteContext,
  type LoftdRemoteContext
} from '../install/loftd-remote-context'
import { loftdHostLayoutNames } from '../install/loftd-host-layout'
import { computeRemoteInstallDir } from '../install/remote-versioned-install'
import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../ssh/targets/ssh-target-registry'

const LOFTD_BIND_HOST = '127.0.0.1'

// Pinned slots must fail on absent markers rather than silently use host Node.
const MANAGED_LOFTD_LEGACY_NODE_PATH = ''

export function requireManagedLoftdInfrastructure() {
  const targetStore = requireManagedLoftdTargetStore()
  const connectionManager = getSshConnectionManager()
  if (!connectionManager) {
    throw new Error(
      'SSH is unavailable on this client; this host’s Agent Loft server is unverifiable.'
    )
  }
  return { connectionManager, targetStore, claims: targetStore.getLoftdRuntimeClaims() }
}

export function requireManagedLoftdTargetStore() {
  const targetStore = getSshTargetRegistryStore()
  if (!targetStore) {
    throw new Error(
      'SSH target state is unavailable; this host’s Agent Loft server is unverifiable.'
    )
  }
  return targetStore
}

export const WSL_HOST_SERVER_ACTION_MESSAGE =
  'Agent Loft runs this server in a WSL distro for you. To stop it, remove the WSL host in Agent Loft; to remove the host without contacting its distro, run `agent-loft environment forget --environment <name> --yes`.'

export async function requireManagedLoftdEnvironment(
  userDataPath: string,
  selector: string
): Promise<{ environment: KnownRuntimeEnvironment; deployment: LoftdSshDeploymentLink }> {
  const environment = await resolveEnvironment(userDataPath, selector)
  const deployment = getLoftdSshDeployment(environment)
  // #49180: a WSL host's server is stopped by removing the host, not by these SSH actions.
  if (environment.loftdDeployment?.kind === 'wsl') {
    throw new Error(WSL_HOST_SERVER_ACTION_MESSAGE)
  }
  if (!deployment || environment.connectionDependency !== 'ssh-tunnel') {
    throw new Error('This server is not managed through an SSH deployment.')
  }
  return { environment, deployment }
}

export async function resolveLinkedLoftdContext(
  environment: KnownRuntimeEnvironment,
  deployment: LoftdSshDeploymentLink,
  signal?: AbortSignal
): Promise<LoftdRemoteContext> {
  const { connectionManager, targetStore } = requireManagedLoftdInfrastructure()
  const target = targetStore.getTarget(deployment.sshTargetId)
  if (
    !target ||
    target.generation !== deployment.sshTargetGeneration ||
    getManagedLoftdFenceEnvironmentId(target) !== environment.id
  ) {
    throw new Error('The SSH registration for this host’s Agent Loft server is no longer valid.')
  }
  const connection = await connectionManager.connect(target)
  return resolveLoftdRemoteContext(target, connection, signal)
}

export function managedLoftdSlot(
  context: LoftdRemoteContext<LoftdHostTarget>,
  port: number,
  signal?: AbortSignal
) {
  return {
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    ...loftdContextLayout(context),
    nodePath: MANAGED_LOFTD_LEGACY_NODE_PATH,
    userDataDir: context.userDataDir,
    bindHost: LOFTD_BIND_HOST,
    port,
    signal
  }
}

export function managedLoftdInstallDir(
  context: LoftdRemoteContext<LoftdHostTarget>,
  version: string
): string {
  return computeRemoteInstallDir(
    loftdHostLayoutNames(context.hostLayout).model,
    context.remoteHome,
    version,
    context.host.pathFlavor
  )
}

/** Accept readiness only from the build this client holds. */
export function probeManagedLoftdReadiness(
  context: LoftdRemoteContext<LoftdHostTarget>,
  localLoftdDir: string,
  fullVersion: string,
  signal?: AbortSignal
): Promise<ServeReadiness> {
  return probeActiveLoftdReadiness(
    {
      conn: context.connection,
      host: context.host,
      remoteInstallDir: managedLoftdInstallDir(context, fullVersion),
      signal
    },
    { buildHash: computeLocalLoftdBuildHash(localLoftdDir), fullVersion }
  )
}

export function managedLoftdDeployPolicy(
  context: Pick<LoftdRemoteContext<LoftdHostTarget>, 'activationRecord'>,
  appVersion: string,
  intent: LoftdUpdateIntent,
  /** Update anyway's confirmed incumbent: a build activated since then is refused. */
  confirmed?: { incumbentVersion: string | null }
): {
  census: LoftdTerminalCensus
  recountCensus: () => Promise<LoftdTerminalCensus>
  releaseIncumbentAdmission: () => Promise<void>
  censusRecord: LoftdActivationRecord
  admitRecord: (record: LoftdActivationRecord, candidateVersion: string) => string | null
} {
  // Only the active daemon can count sessions; guessing zero risks restarting live terminals.
  const census: LoftdTerminalCensus = context.activationRecord.active
    ? UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
    : { liveSessions: 0, startedSinceActivation: 0, daemonProtocolVersion: null }
  return {
    census,
    recountCensus: async () => census,
    releaseIncumbentAdmission: async () => {},
    censusRecord: context.activationRecord,
    // Only the fenced read can reject newer migrated state or rolled-back builds on this unlinked path.
    admitRecord: confirmed
      ? admitConfirmedIncumbent(
          admitLoftdRecordForIntent(intent, appVersion),
          confirmed.incumbentVersion
        )
      : admitLoftdRecordForIntent(intent, appVersion)
  }
}

// Force can override live terminal counts, and an answered uncounted census once the planner proves no daemon is running.
export function isForceableLoftdDeferral(deferral: { code: string; forceable?: true }): boolean {
  return (
    deferral.code === LOFTD_UPDATE_TERMINALS_RUNNING_CODE ||
    (deferral.forceable === true && isLoftdUncountedTerminalsDeferral(deferral.code))
  )
}
