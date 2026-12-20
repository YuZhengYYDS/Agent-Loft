// Journal instance-bound stop under the activation fence; refuse live/unknown terminal census and deactivate only after proven exit.
import { randomUUID } from 'node:crypto'
import type { LoftdActivationRecord } from '../activation/loftd-activation-record'
import {
  readLoftdActivationRecord,
  writeLoftdActivationRecord
} from '../activation/loftd-activation-record-store'
import { sameLoftdActivationRecord } from '../activation/loftd-activation-transaction'
import { writeLoftdActivationTransaction } from '../activation/loftd-activation-transaction-store'
import { withLoftdActivationLock } from '../activation/loftd-activation-lock'
import { loftdActivationFenceRefusal } from '../activation/loftd-activation-fence-hold'
import { runFencedStop } from '../activation/loftd-fenced-stop'
import {
  committedLoftdDecommissionRecord,
  createLoftdDecommissionTransaction,
  withLoftdDecommissionProcessExited,
  withLoftdDecommissionStopDispatched
} from '../lifecycle/loftd-decommission-transaction'
import {
  createLoftdManagedStopRequest,
  readRemoteLoftdManagedStopTarget
} from '../lifecycle/loftd-managed-remote-stop'
import { settleLoftdDecommissionStop } from '../lifecycle/loftd-decommission-stop'
import type { LoftdSlotOptions } from '../activation/loftd-recovery-slot'
import type { LoftdDecommissionResult } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-decommission'
import {
  describeLoftdLiveWork,
  LOFTD_UPDATE_ADMISSION_FENCE_MS,
  type LoftdTerminalCensus
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import type { LoftdTerminalCensusRequestOptions } from '../lifecycle/loftd-terminal-census-client'

type LoftdDecommissionOptions = LoftdSlotOptions & {
  /** Refuse if the host record changed since caller review. */
  record: LoftdActivationRecord
  /** Fresh census must prove no live or uncounted terminals. */
  census: LoftdTerminalCensus
  fencedCensus?: (options: LoftdTerminalCensusRequestOptions) => Promise<LoftdTerminalCensus>
  now?: () => Date
}

type Refusal = Extract<LoftdDecommissionResult, { outcome: 'refused' }>

function refuse(verdict: Refusal['verdict'], code: string, reason: string): Refusal {
  return { outcome: 'refused', verdict, code, reason }
}

function censusRefusal(census: LoftdTerminalCensus): Refusal | null {
  if (census.liveSessions === null) {
    return refuse(
      'unverifiable',
      'orcad_decommission_census_unavailable',
      'The terminal daemon did not answer a session count, so decommissioning could end ' +
        'running work. Retry when the host answers.'
    )
  }
  if (census.liveSessions > 0) {
    return refuse(
      'live',
      'orcad_decommission_terminals_running',
      `This host still has ${describeLoftdLiveWork(census.liveSessions, census.liveRelays)}. ` +
        'Close them before decommissioning the server.'
    )
  }
  return null
}

export async function decommissionRemoteLoftd(
  options: LoftdDecommissionOptions
): Promise<LoftdDecommissionResult> {
  const now = options.now ?? ((): Date => new Date())
  return withLoftdActivationLock(
    options,
    async (lock) => {
      const record = await readLoftdActivationRecord(options)
      if (!sameLoftdActivationRecord(record, options.record)) {
        return refuse(
          'unverifiable',
          'orcad_decommission_record_changed',
          'The host activation record changed since it was reviewed. Refresh and try again.'
        )
      }
      const activeVersion = record.active
      if (!activeVersion) {
        return refuse(
          'unverifiable',
          'orcad_decommission_nothing_active',
          'No orcad version is active on this host, so there is nothing to decommission.'
        )
      }
      const census = censusRefusal(options.census)
      if (census) {
        return census
      }
      const target = await readRemoteLoftdManagedStopTarget(options, activeVersion)
      if (target.state === 'refused') {
        return refuse(target.verdict, target.code, target.reason)
      }

      let transaction = createLoftdDecommissionTransaction({
        transactionId: randomUUID(),
        recordBefore: { ...record, active: activeVersion },
        now: now()
      })
      const prepared = transaction
      const prepare = () => writeLoftdActivationTransaction(options, prepared)
      const stale = (): Refusal =>
        refuse(
          'unverifiable',
          'orcad_decommission_census_stale',
          'The terminal count may have gone stale before stopping the server. Retry when ready.'
        )
      const dispatch = async (admissionDeadline?: number, stillFenced?: () => boolean) => {
        lock.retainOnError()
        const stopRequest = createLoftdManagedStopRequest(
          target.context,
          transaction.transactionId,
          admissionDeadline
        )
        // Persist the exact request before the command may deliver it.
        transaction = withLoftdDecommissionStopDispatched(prepared, stopRequest, now())
        await writeLoftdActivationTransaction(options, transaction)
        if (stillFenced && !stillFenced()) {
          await prepare()
          return { state: 'stale' as const }
        }
        return settleLoftdDecommissionStop(options, stopRequest, stillFenced)
      }
      let settlement: Awaited<ReturnType<typeof dispatch>>
      const count = options.fencedCensus
      if (target.fencedManagedStop && count) {
        const fenced = await runFencedStop({
          admissionFenceId: transaction.transactionId,
          recountCensus: (admissionFenceId) =>
            count({ admissionFenceId, closeAdmissionForMs: LOFTD_UPDATE_ADMISSION_FENCE_MS }),
          releaseIncumbentAdmission: async (admissionFenceId) => {
            await count({ admissionFenceId, closeAdmissionForMs: 0 })
          },
          now: () => now().getTime(),
          refuse: (recount) => censusRefusal(recount) ?? fencedCensusRefusal(recount),
          prepare,
          stale,
          stop: (stillFenced, deadline) => dispatch(deadline, stillFenced),
          stopMayHaveBeenSent: (result) => result.state === 'unsettled' || result.state === 'exited'
        })
        if ('refused' in fenced) {
          return fenced.refused
        }
        settlement = fenced.stopped
      } else {
        await prepare()
        settlement = await dispatch()
      }
      if (settlement.state === 'stale') {
        return stale()
      }
      if (settlement.state === 'withdrawn') {
        return refuse(settlement.verdict, 'orcad_decommission_stop_withdrawn', settlement.reason)
      }
      if (settlement.state === 'unsettled') {
        lock.retain()
        return refuse(settlement.verdict, 'orcad_decommission_stop_unsettled', settlement.reason)
      }
      transaction = withLoftdDecommissionProcessExited(transaction, now())
      await writeLoftdActivationTransaction(options, transaction)
      await writeLoftdActivationRecord(options, committedLoftdDecommissionRecord(transaction))
      return {
        outcome: 'decommissioned',
        version: activeVersion,
        retirement: settlement.retirement
      }
    },
    async () => {
      const refusal = await loftdActivationFenceRefusal(options, 'stop')
      return refuse('unverifiable', refusal.code, refusal.reason)
    }
  )
}

function fencedCensusRefusal(census: LoftdTerminalCensus): Refusal | null {
  if (!census.admissionClosedUntil || census.chatSessions == null) {
    return refuse(
      'unverifiable',
      'orcad_decommission_census_unavailable',
      'The server could not fence new launches and count live work. Retry when the host answers.'
    )
  }
  if (census.chatSessions > 0) {
    return refuse(
      'live',
      'orcad_decommission_chats_running',
      'Chats are still running on this host. Close them before decommissioning the server.'
    )
  }
  return null
}
