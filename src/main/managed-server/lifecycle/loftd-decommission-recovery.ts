import { writeLoftdActivationRecord } from '../activation/loftd-activation-record-store'
import type { LoftdActivationRecoveryResult } from '../activation/loftd-activation-recovery'
import type { LoftdDecommissionRecoveryPlan } from './loftd-decommission-transaction'
import { recoverFencedLoftdStop, settleLoftdDecommissionStop } from './loftd-decommission-stop'
import {
  loftdLivenessProbeCommand,
  loftdLivenessProvenExited,
  parseLoftdLiveness
} from '../install/loftd-remote-launch'
import { execLoftdRemote } from '../install/loftd-remote-runtime-control'
import {
  ensureLoftdSlotServing,
  loftdSlotDir,
  resolveLoftdSlotIdentity,
  type LoftdSlotOptions
} from '../activation/loftd-recovery-slot'

/** Only proven exit clears an interrupted decommission journal. */
export async function reconcileLoftdDecommission(
  options: LoftdSlotOptions,
  plan: LoftdDecommissionRecoveryPlan
): Promise<LoftdActivationRecoveryResult> {
  if (plan.action === 'keep-serving') {
    const identity = await resolveLoftdSlotIdentity(options, plan.version)
    return {
      outcome: 'recovered',
      resolution: 'restored-incumbent',
      activeVersion: plan.version,
      readiness: await ensureLoftdSlotServing(options, identity)
    }
  }
  if (plan.action === 'resume-stop') {
    const settlement = await (plan.request.schemaVersion === 2
      ? recoverFencedLoftdStop(options, plan.request)
      : settleLoftdDecommissionStop(options, plan.request))
    if (settlement.state === 'unsettled') {
      return {
        outcome: 'refused',
        verdict: settlement.verdict,
        code: 'orcad_recovery_decommission_unsettled',
        reason: settlement.reason
      }
    }
    if (settlement.state === 'withdrawn') {
      return reconcileLoftdDecommission(options, {
        action: 'keep-serving',
        version: plan.request.version
      })
    }
    return reconcileLoftdDecommission(options, {
      action: 'confirm-decommissioned',
      version: plan.request.version,
      record: plan.record
    })
  }
  // Live or unanswered slots retain the fence; only proven exit permits commit.
  const liveness = parseLoftdLiveness(
    await execLoftdRemote(
      options,
      loftdLivenessProbeCommand(options.host, loftdSlotDir(options, plan.version))
    )
  )
  if (!loftdLivenessProvenExited(liveness)) {
    return {
      outcome: 'refused',
      verdict: liveness === 'LIVE' ? 'live' : 'unverifiable',
      code: 'orcad_recovery_decommissioned_slot_not_exited',
      reason: `orcad ${plan.version} is recorded as stopped but is ${liveness.toLowerCase()}.`
    }
  }
  if (plan.record) {
    await writeLoftdActivationRecord(options, plan.record)
  }
  return { outcome: 'recovered', resolution: 'committed', activeVersion: null, readiness: null }
}
