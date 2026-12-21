/** Which census an activation may plan on, and when it asks the candidate which daemons are alive. */
import type { LoftdDeployOptions } from '../install/loftd-remote-deploy'
import type { LoftdActivationRecord } from './loftd-activation-record'
import { planLoftdUpdate, type LoftdUpdateForce } from './loftd-update-plan'
import {
  isAnsweredLoftdTerminalCensus,
  type LoftdTerminalCensus,
  UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import {
  censusNeedsHostDaemonProtocols,
  CURRENT_LOFTD_DAEMON_PROTOCOL
} from './loftd-daemon-protocol-crossing'

export type LoftdUpdatePlan = ReturnType<typeof planLoftdUpdate>

export function countedLockedRecord(
  options: Pick<LoftdDeployOptions, 'censusRecord'>,
  record: LoftdActivationRecord
): boolean {
  const counted = options.censusRecord
  return (
    !counted || (counted.active === record.active && counted.activatedAt === record.activatedAt)
  )
}

/** A census of another incumbent cannot authorize stopping this one. */
export function censusForLockedRecord(
  options: Pick<LoftdDeployOptions, 'censusRecord' | 'census'>,
  record: LoftdActivationRecord
): LoftdTerminalCensus {
  return countedLockedRecord(options, record) ? options.census : UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
}

/** Old hosts cannot name mixed generations, nor a dead daemon count sessions; the candidate can. */
export function asksCandidateForLiveDaemons(
  census: LoftdTerminalCensus,
  force: LoftdUpdateForce | undefined
): boolean {
  // Only full force probes an uncounted census: a failed probe must not mark a deferred host incompatible.
  return (
    censusNeedsHostDaemonProtocols(census) ||
    // A stopped incumbent leaves only daemons to rule out, and only the candidate can (#52171).
    census.incumbentStopped === true ||
    (force === true && census.liveSessions === null && isAnsweredLoftdTerminalCensus(census))
  )
}

/** Whether a deferral may still clear once the candidate names the live daemons. */
export function awaitsCandidateDaemonProbe(
  census: LoftdTerminalCensus,
  plan: LoftdUpdatePlan,
  asksCandidate: boolean
): boolean {
  return (
    asksCandidate &&
    plan.action === 'defer' &&
    (plan.code === 'loftd_update_daemon_protocol_unverifiable' || census.incumbentStopped === true)
  )
}

export function loftdUpdatePlanner(
  record: LoftdActivationRecord,
  candidateVersion: string,
  force: LoftdUpdateForce | undefined
): (census: LoftdTerminalCensus, hostDaemonProtocols?: readonly number[]) => LoftdUpdatePlan {
  return (census, hostDaemonProtocols) =>
    planLoftdUpdate({
      record,
      candidateVersion,
      census,
      candidateDaemonProtocol: CURRENT_LOFTD_DAEMON_PROTOCOL,
      ...(hostDaemonProtocols ? { hostDaemonProtocols } : {}),
      ...(force !== undefined ? { force } : {})
    })
}
