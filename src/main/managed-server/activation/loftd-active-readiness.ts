import { evaluateLoftdActivation, type LoftdActivationExpectation } from './loftd-activation-gate'
import {
  loftdLivenessProbeCommand,
  parseLoftdLiveness,
  type LoftdLaunchSpec,
  type LoftdReadinessParse
} from '../install/loftd-remote-launch'
import {
  execLoftdRemote,
  launchLoftdAndAwaitReadiness,
  type LoftdRemoteExecTarget
} from '../install/loftd-remote-runtime-control'
import {
  parseLoftdReadinessWaitOutput,
  readLoftdReadinessNowCommand
} from '../install/loftd-remote-readiness-wait'
import type { ServeReadiness } from '../../server/serve-readiness'
import { withLoftdLogTail } from '../install/loftd-remote-log-tail'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

type LoftdReadinessFailureVerdict = 'exited' | 'unverifiable' | 'rejected'

export class LoftdActiveReadinessError extends Error {
  constructor(
    readonly verdict: LoftdReadinessFailureVerdict,
    message: string
  ) {
    super(message)
    this.name = 'LoftdActiveReadinessError'
  }
}

/** A launched loftd that did not publish acceptable readiness; inspection failures stay the base error. */
export class LoftdLaunchReadinessError extends LoftdActiveReadinessError {
  constructor(
    verdict: LoftdReadinessFailureVerdict,
    message: string,
    /** A setup deferral code, when the host proved why the launch failed. */
    readonly code?: string
  ) {
    super(verdict, message)
    this.name = 'LoftdLaunchReadinessError'
  }
}

function gatedReadiness(
  parsed: LoftdReadinessParse,
  expectation: LoftdActivationExpectation,
  label: string
): ServeReadiness {
  const readiness = parsed.state === 'ready' ? parsed.readiness : null
  const verdict = evaluateLoftdActivation(readiness, expectation)
  if (verdict.decision === 'reject') {
    throw new LoftdActiveReadinessError(
      'rejected',
      `${label} failed its readiness check: ${verdict.reason}`
    )
  }
  if (!readiness) {
    throw new LoftdActiveReadinessError(
      'rejected',
      `${label} passed activation without a readiness payload.`
    )
  }
  const coverage = loftdDaemonCoverageRefusal(readiness)
  if (coverage) {
    throw new LoftdActiveReadinessError('rejected', `${label} ${coverage}`)
  }
  return readiness
}

/** Require PTY self-test coverage, or handshake on platforms that cannot spawn-probe. Older slots without coverage metadata retain the identity-only gate. */
function loftdDaemonCoverageRefusal(readiness: ServeReadiness): string | null {
  const health = readiness.health
  const coverage = health?.terminalDaemon?.selfTest?.coverage
  if (!health || coverage === undefined || coverage === 'pty-spawn') {
    return null
  }
  if (coverage === 'handshake' && health.platform === 'win32') {
    return null
  }
  return (
    `reported terminal-daemon coverage '${String(coverage)}', which does not prove a PTY can ` +
    `be created on ${health.platform}.`
  )
}

export async function probeActiveLoftdReadiness(
  target: LoftdRemoteExecTarget & { remoteInstallDir: string },
  expectation: LoftdActivationExpectation
): Promise<ServeReadiness> {
  assertActiveLoftdLive(
    await execLoftdRemote(target, loftdLivenessProbeCommand(target.host, target.remoteInstallDir)),
    expectation
  )
  return activeLoftdReadinessFromOutput(
    target.host,
    await execLoftdRemote(
      target,
      readLoftdReadinessNowCommand(target.host, target.remoteInstallDir)
    ),
    expectation
  )
}

/** Throws unless the liveness probe's answer proves the active slot's process is running. */
export function assertActiveLoftdLive(
  livenessOutput: string,
  expectation: LoftdActivationExpectation
): void {
  const liveness = parseLoftdLiveness(livenessOutput)
  if (liveness === 'DEAD') {
    throw new LoftdActiveReadinessError(
      'exited',
      `orcad ${expectation.fullVersion} is recorded active but its process has exited.`
    )
  }
  if (liveness === 'NEVER_LAUNCHED') {
    throw new LoftdActiveReadinessError(
      'exited',
      `orcad ${expectation.fullVersion} is recorded active but was never started from its install directory.`
    )
  }
  if (liveness !== 'LIVE') {
    throw new LoftdActiveReadinessError(
      'unverifiable',
      `orcad ${expectation.fullVersion} process state is unverifiable.`
    )
  }
}

export function activeLoftdReadinessFromOutput(
  host: RemoteHostPlatform,
  readinessOutput: string,
  expectation: LoftdActivationExpectation
): ServeReadiness {
  return gatedReadiness(
    parseLoftdReadinessWaitOutput(host, readinessOutput),
    expectation,
    'The active orcad'
  )
}

/** Accept recovery/rollback launches only when they prove the expected build. */
export async function launchLoftdSlotAndAwaitReadiness(
  target: LoftdRemoteExecTarget & {
    readinessTimeoutMs?: number
    sleep?: (ms: number) => Promise<void>
  },
  spec: LoftdLaunchSpec,
  expectation: LoftdActivationExpectation
): Promise<ServeReadiness> {
  const parsed = await launchLoftdAndAwaitReadiness(target, spec)
  try {
    return gatedReadiness(parsed, expectation, `orcad ${spec.fullVersion}`)
  } catch (error) {
    if (!(error instanceof LoftdActiveReadinessError)) {
      throw error
    }
    const message = await withLoftdLogTail(target, spec.remoteInstallDir, error.message)
    throw new LoftdLaunchReadinessError(error.verdict, message)
  }
}
