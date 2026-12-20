// Rollback restores a pre-activation snapshot: older builds may not understand newer state.
// Stop, rescue, restore, then launch; the rescue and fenced journal allow recovery of interrupted steps.
import { logLoftdActivationOutcome } from '../activation/loftd-activation-outcome-log'
import type { LoftdHostTransport } from './loftd-host-transport'
import type { LoftdActivationRecord } from '../activation/loftd-activation-record'
import type { LoftdTerminalCensus } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import type { LoftdActivationVerdict } from '../activation/loftd-activation-gate'
import type { LoftdDaemonProtocolFacts } from '../activation/loftd-daemon-protocol-crossing'
import { readLoftdActivationRecord } from '../activation/loftd-activation-record-store'
import { sameLoftdActivationRecord } from '../activation/loftd-activation-transaction'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  resolveLoftdActivationReadinessTimeout,
  withLoftdActivationLock
} from '../activation/loftd-activation-lock'
import { loftdActivationFenceRefusal } from '../activation/loftd-activation-fence-hold'
import { LOFTD_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/loftd-distribution/loftd-profile-preflight'
import { rollbackLoftdLocked } from '../lifecycle/loftd-rollback-transition'

export type LoftdRollbackOptions = {
  conn: LoftdHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  record: LoftdActivationRecord
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  census: LoftdTerminalCensus
  /** Close terminal admission, then recount under the host lock; any failure is unverifiable. */
  recountCensus: (admissionFenceId?: string) => Promise<LoftdTerminalCensus>
  /** Reopen admission if rollback leaves the incumbent serving. */
  releaseIncumbentAdmission: (admissionFenceId?: string) => Promise<void>
  /** Expected hash from the client's copy of the rollback target. */
  targetBuildHash: string
  /** Protocol facts from the same target bytes. */
  targetDaemonProtocol: LoftdDaemonProtocolFacts
  readinessTimeoutMs?: number
  now?: () => Date
  sleep?: (ms: number) => Promise<void>
  signal?: AbortSignal
}

export type LoftdRollbackResult =
  | { outcome: 'rolled-back'; target: string; discarded: string[]; verdict: LoftdActivationVerdict }
  | { outcome: 'refused'; code: string; reason: string }
  | { outcome: 'failed'; code: string; reason: string }

export async function rollbackLoftd(input: LoftdRollbackOptions): Promise<LoftdRollbackResult> {
  const options = {
    ...input,
    readinessTimeoutMs: resolveLoftdActivationReadinessTimeout(
      input.readinessTimeoutMs,
      LOFTD_STARTUP_READINESS_TIMEOUT_MS
    )
  }
  return logLoftdActivationOutcome(
    `rollback to ${options.record.previous ?? 'none'}`,
    () =>
      withLoftdActivationLock(
        options,
        async (lock) => {
          if (
            !sameLoftdActivationRecord(await readLoftdActivationRecord(options), options.record)
          ) {
            return {
              outcome: 'refused',
              code: 'orcad_rollback_record_changed',
              reason:
                'The host activation record changed while this rollback was waiting. Refresh the ' +
                'host state and review the new rollback target before trying again.'
            }
          }
          return rollbackLoftdLocked(options, lock)
        },
        async () => {
          const { code, reason } = await loftdActivationFenceRefusal(options, 'rollback')
          return { outcome: 'refused', code, reason }
        }
      ),
    ['rolled-back']
  )
}
