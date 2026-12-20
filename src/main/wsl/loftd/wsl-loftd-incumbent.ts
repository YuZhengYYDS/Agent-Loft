/** E1: open a temporary bridge for incumbent census before activation. Unproven state is unverifiable, never zero; WSL has no standing deploy tunnel. */
import { pairedRuntimeConnectionFromOffer } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'
import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import { LOFTD_MANAGED_REMOTE_PORT } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import {
  type LoftdTerminalCensus,
  UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import type { ServeReadiness } from '../../server/serve-readiness'
import { probeActiveLoftdReadiness } from '../../managed-server/activation/loftd-active-readiness'
import { loftdBoundPort } from '../../managed-server/lifecycle/loftd-managed-bound-port'
import { managedLoftdInstallDir } from '../../managed-server/lifecycle/loftd-managed-runtime-context'
import { wakeStoppedManagedLoftd } from '../../managed-server/lifecycle/loftd-managed-wake'
import type { LoftdRemoteContext } from '../../managed-server/install/loftd-remote-context'
import {
  slotProvenStopped,
  type LoftdSlotOptions
} from '../../managed-server/activation/loftd-recovery-slot'
import { errorMessage } from '../../../shared/errors/error-message'
import { readRemoteLoftdBuildHash } from '../../managed-server/install/loftd-remote-build-hash'
import {
  requestLoftdTerminalCensus,
  type LoftdTerminalCensusRequestOptions
} from '../../managed-server/lifecycle/loftd-terminal-census-client'
import { updateTerminalCounts } from '../../managed-server/activation/loftd-fenced-stop'
import { tunneledLoftdPairingCode } from '../../managed-server/lifecycle/loftd-tunneled-pairing'
import type { StartedPortForward } from '../../ssh/port-forwarding/ssh-port-forward-provider'
import type { LoftdHostTransport } from '../../managed-server/install/loftd-host-transport'
import type { WslLoftdHostTarget } from './wsl-loftd-host-target'
import { listenWslLoftdStdioBridge } from './wsl-loftd-stdio-bridge'
import { sliceAtCodeUnitLimit } from '../../../shared/text/surrogate-safe-text-slice'

export type WslLoftdIncumbent = {
  census: LoftdTerminalCensus
  /** The incumbent's proven readiness; null when it could not be started or proven. */
  readiness: ServeReadiness | null
  /** Recount without wake and close terminal admission before activation stops the incumbent; unreadable never means zero. */
  recount: (admissionFenceId?: string) => Promise<LoftdTerminalCensus>
  /** Reopens the admission `recount` closed, when the incumbent keeps running. */
  releaseAdmission: (admissionFenceId?: string) => Promise<void>
}

type IncumbentArgs = {
  context: LoftdRemoteContext<WslLoftdHostTarget>
  slot: LoftdSlotOptions
  /** This desktop's enrolled pairing; null before its first pairing. */
  paired?: PairingOffer | null
  /** The staged candidate, whose runtime can read owner records if the incumbent's broke (#52171). */
  candidateVersion?: string
}

const UNREADABLE: WslLoftdIncumbent = {
  census: UNVERIFIABLE_LOFTD_TERMINAL_CENSUS,
  readiness: null,
  recount: async () => UNVERIFIABLE_LOFTD_TERMINAL_CENSUS,
  releaseAdmission: async () => {}
}

/** An incumbent never woken has no daemon to ask; say which check stopped it, not that the daemon was silent. */
function unreadableBecause(because: string): WslLoftdIncumbent {
  const census = {
    ...UNVERIFIABLE_LOFTD_TERMINAL_CENSUS,
    unansweredBecause: because
  }
  return { ...UNREADABLE, census, recount: async () => census }
}

function wakeBlockedReason(
  wake: Awaited<ReturnType<typeof wakeStoppedManagedLoftd>>,
  version: string
): string | null {
  if (wake.outcome === 'unverifiable') {
    return (
      `Agent Loft could not tell whether orcad ${version} is still running on the host: its PID ` +
      'check was inconclusive, or another process still runs that build.'
    )
  }
  if (wake.outcome === 'fenced') {
    return 'Another launch or update holds the activation lock on the host.'
  }
  return wake.outcome === 'recovery-refused' ? wake.reason : null
}

export type WslLoftdIncumbentDependencies = {
  wake: typeof wakeStoppedManagedLoftd
  probe: typeof probeActiveLoftdReadiness
  readBuildHash: typeof readRemoteLoftdBuildHash
  listen: (
    transport: LoftdHostTransport,
    remotePort: number,
    target: WslLoftdHostTarget
  ) => Promise<StartedPortForward>
  census: typeof requestLoftdTerminalCensus
  provenStopped: typeof slotProvenStopped
}

const DEFAULT_DEPENDENCIES: WslLoftdIncumbentDependencies = {
  wake: wakeStoppedManagedLoftd,
  probe: probeActiveLoftdReadiness,
  readBuildHash: readRemoteLoftdBuildHash,
  listen: (transport, remotePort, target) =>
    listenWslLoftdStdioBridge(transport, {
      environmentId: target.id,
      distro: target.distro,
      remotePort,
      localPort: 0,
      label: `Agent Loft server in WSL: ${target.label} (update check)`
    }),
  census: requestLoftdTerminalCensus,
  provenStopped: slotProvenStopped
}

/** Wake reboot/idle-stopped incumbent, census its daemon, then close the temporary bridge before returning. */
export async function readWslLoftdIncumbent(
  args: IncumbentArgs,
  dependencies: WslLoftdIncumbentDependencies = DEFAULT_DEPENDENCIES
): Promise<WslLoftdIncumbent> {
  const record = args.context.activationRecord
  const activatedAt = record.activatedAt ? Date.parse(record.activatedAt) : Number.NaN
  if (!record.active || !Number.isFinite(activatedAt) || activatedAt < 0) {
    return UNREADABLE
  }
  let readiness: ServeReadiness
  try {
    const wake = await dependencies.wake(args.slot)
    if (wake.outcome === 'started') {
      readiness = wake.readiness
    } else if (wake.outcome === 'serving') {
      const remoteInstallDir = managedLoftdInstallDir(args.context, record.active)
      readiness = await dependencies.probe(
        { ...args.slot, remoteInstallDir },
        {
          buildHash: await dependencies.readBuildHash(args.slot, remoteInstallDir),
          fullVersion: record.active
        }
      )
    } else {
      const because = wakeBlockedReason(wake, record.active)
      return because ? unreadableBecause(because) : UNREADABLE
    }
  } catch (error) {
    return await stoppedIncumbent(args, record.active, error, dependencies)
  }
  const counts = updateTerminalCounts((options) =>
    countIncumbentTerminals(args, readiness, activatedAt, dependencies, options)
  )
  return {
    census: await counts.countFirst(),
    readiness,
    recount: counts.recountCensus,
    releaseAdmission: counts.releaseIncumbentAdmission
  }
}

/** A failed wake may leave the incumbent proven dead (#52171); then only daemons, which the candidate probes, can hold terminals. */
async function stoppedIncumbent(
  args: IncumbentArgs,
  version: string,
  error: unknown,
  dependencies: WslLoftdIncumbentDependencies
): Promise<WslLoftdIncumbent> {
  const remoteDir = managedLoftdInstallDir(args.context, version)
  // A live data-root owner (e.g. orcad_instance_lock_held) means the incumbent survived its PID record.
  const fallback = args.candidateVersion
    ? [managedLoftdInstallDir(args.context, args.candidateVersion)]
    : []
  const provenStopped = (): Promise<boolean> =>
    dependencies.provenStopped(args.slot, remoteDir, fallback)
  try {
    if (!(await provenStopped())) {
      return UNREADABLE
    }
  } catch {
    return UNREADABLE
  }
  const census: LoftdTerminalCensus = {
    ...UNVERIFIABLE_LOFTD_TERMINAL_CENSUS,
    inProcessSessions: 0,
    incumbentStopped: true,
    unansweredBecause: `orcad ${version} is not running and could not be started: ${launchFailureSummary(error)}`
  }
  return {
    census,
    readiness: null,
    // The activation recounts under its fence; another client may have started the slot since.
    recount: async () =>
      (await provenStopped().catch(() => false)) ? census : UNVERIFIABLE_LOFTD_TERMINAL_CENSUS,
    releaseAdmission: async () => {}
  }
}

const LAUNCH_FAILURE_SUMMARY_MAX_CHARS = 240

/** The deferral reason reaches the UI; keep the first line, never the appended orcad.log tail. */
export function launchFailureSummary(error: unknown): string {
  const first = errorMessage(error).split(/\r?\n/u)[0]?.trim() ?? ''
  return first.length > LAUNCH_FAILURE_SUMMARY_MAX_CHARS
    ? `${sliceAtCodeUnitLimit(first, LAUNCH_FAILURE_SUMMARY_MAX_CHARS - 1)}…`
    : first
}

async function countIncumbentTerminals(
  args: IncumbentArgs,
  readiness: ServeReadiness,
  activatedAt: number,
  dependencies: WslLoftdIncumbentDependencies,
  options: LoftdTerminalCensusRequestOptions
): Promise<LoftdTerminalCensus> {
  let forward: StartedPortForward | null = null
  try {
    forward = await dependencies.listen(
      args.slot.conn,
      loftdBoundPort(readiness) ?? LOFTD_MANAGED_REMOTE_PORT,
      args.context.target
    )
    // Use enrolled grants; startup offers would enroll a fresh device on every census.
    const offer = parsePairingCode(
      tunneledLoftdPairingCode(readiness, forward.entry.localPort, args.paired)
    )
    if (!offer) {
      return UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
    }
    return await dependencies.census(
      pairedRuntimeConnectionFromOffer(offer),
      activatedAt,
      undefined,
      options
    )
  } catch {
    return UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
  } finally {
    await forward?.close().catch(() => {})
  }
}
