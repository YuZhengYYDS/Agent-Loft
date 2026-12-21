/** Reuse SSH update admission: keep newer, rolled-back or launch-rejected incumbents serving; fenced activation replans before committing. */
import {
  LOFTD_HOST_NEWER_DEFERRAL_CODE,
  LOFTD_UPDATE_WSL_MOVE_RUNNING_CODE,
  type WslHostDeferredUpdate,
  type WslHostPastLiveTerminals
} from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import { refuseLoftdHostDowngrade } from '../../managed-server/activation/loftd-host-version-admission'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { LoftdActivationRecord } from '../../managed-server/activation/loftd-activation-record'
import { readLoftdActivationRecord } from '../../managed-server/activation/loftd-activation-record-store'
import { readLoftdActivationTransaction } from '../../managed-server/activation/loftd-activation-transaction-store'
import { isWaitingLoftdUpdateDeferral } from '../../managed-server/lifecycle/loftd-managed-auto-update'
import {
  managedLoftdUpdateForce,
  loftdUpdateSkipRefusal,
  planLoftdUpdateForIntent,
  type ManagedLoftdAutoUpdatePlan,
  type LoftdUpdateIntent
} from '../../managed-server/lifecycle/loftd-managed-update-decision'
import {
  loftdUpdateFailureThisLaunch,
  recordLoftdUpdateFailedThisLaunch,
  type LoftdUpdateFailure,
  type LoftdUpdateFailureHost
} from '../../managed-server/lifecycle/loftd-managed-update-failure-memory'
import { LOFTD_ACTIVATION_POLICY_REFUSED_CODE } from '../../managed-server/activation/loftd-installed-activation'
import {
  loftdSlotDir,
  slotProvenStopped,
  type LoftdSlotOptions
} from '../../managed-server/activation/loftd-recovery-slot'
import { adoptRunningLoftdVersion } from '../../managed-server/activation/loftd-running-version-adoption'
import type { WslLoftdLaunch } from './wsl-loftd-launch-contract'
import type { LoftdUpdateForce } from '../../managed-server/activation/loftd-update-plan'
import {
  isForceableLoftdDeferral,
  managedLoftdDeployPolicy
} from '../../managed-server/lifecycle/loftd-managed-runtime-context'
import type { LoftdTerminalCensus } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'

type WslLoftdReadyLaunch = Extract<WslLoftdLaunch, { outcome: 'ready' }>

export type WslLoftdUpdateAdmission =
  | {
      action: 'serve'
      version: string
      readiness: ServeReadiness
      deferredUpdate: WslHostDeferredUpdate | null
    }
  /** Another run holds the host fence; a later connect adopts or deploys. */
  | { action: 'defer'; deferredUpdate: WslHostDeferredUpdate }
  /** Deploy this app's build on this record. */
  | { action: 'deploy'; record: LoftdActivationRecord }

export async function admitWslLoftdUpdate(args: {
  slot: LoftdSlotOptions
  record: LoftdActivationRecord
  candidateVersion: string
  appVersion: string
  host: LoftdUpdateFailureHost
  intent: LoftdUpdateIntent
  /** A project move to this distro runs here: a redeploy would cut it off, even when forced. */
  moveRunning?: boolean
}): Promise<WslLoftdUpdateAdmission> {
  const { record, candidateVersion, appVersion } = args
  const incumbent = record.active
  if (!incumbent) {
    return { action: 'deploy', record }
  }
  const failure = loftdUpdateFailureThisLaunch(args.host)
  const plan = planLoftdUpdateForIntent(args.intent, {
    record,
    candidateVersion,
    appVersion,
    failedBefore: failure !== null
  })
  const heldForMove = args.moveRunning === true && plan.action === 'update'
  if (!heldForMove && (plan.action !== 'skip' || plan.reason === 'current')) {
    return { action: 'deploy', record }
  }
  const adopted = await adoptRunningLoftdVersion(args.slot, record, candidateVersion).catch(
    async (error: unknown) => {
      // An incumbent proven dead and unable to start has nothing to keep serving; deploy re-plans (#52171).
      const dir = (version: string): string => loftdSlotDir(args.slot, version)
      const stopped = await slotProvenStopped(args.slot, dir(incumbent), [
        dir(candidateVersion)
      ]).catch(() => false)
      if (!stopped) {
        throw error
      }
      return null
    }
  )
  if (!adopted) {
    // Nothing active any more: deploy on the record the wake read; its fenced admission re-plans.
    return { action: 'deploy', record: await readLoftdActivationRecord(args.slot) }
  }
  if ('outcome' in adopted) {
    const { candidateVersion: version, code, reason, forceable } = adopted
    return {
      action: 'defer',
      deferredUpdate: { candidateVersion: version, code, reason, forceable: forceable === true }
    }
  }
  return {
    action: 'serve',
    version: adopted.version,
    readiness: adopted.readiness,
    deferredUpdate:
      adopted.version === candidateVersion
        ? null
        : heldForMove
          ? {
              candidateVersion,
              code: LOFTD_UPDATE_WSL_MOVE_RUNNING_CODE,
              reason:
                'A project is moving to this WSL host; its server updates once the move finishes.',
              forceable: false
            }
          : skippedUpdateHint(plan, failure, record, candidateVersion, appVersion)
  }
}

/** The launch an admission ends in, or the record to deploy on. */
export async function admitWslLoftdLaunch(
  args: Parameters<typeof admitWslLoftdUpdate>[0],
  distro: string,
  readyLaunch: (serving: {
    fullVersion: string
    readiness: ServeReadiness
  }) => Promise<WslLoftdReadyLaunch>
): Promise<WslLoftdLaunch | LoftdActivationRecord> {
  const admission = await admitWslLoftdUpdate(args)
  if (admission.action === 'deploy') {
    return admission.record
  }
  if (admission.action === 'defer') {
    return { outcome: 'deferred', distro, ...admission.deferredUpdate }
  }
  const ready = await readyLaunch({
    fullVersion: admission.version,
    readiness: admission.readiness
  })
  return admission.deferredUpdate ? { ...ready, deferredUpdate: admission.deferredUpdate } : ready
}

/** Offer Update/Force for retriable host deferrals; newer hosts get no hint because Update cannot change that refusal. */
function skippedUpdateHint(
  plan: ManagedLoftdAutoUpdatePlan,
  failure: LoftdUpdateFailure | null,
  record: LoftdActivationRecord,
  candidateVersion: string,
  appVersion: string
): WslHostDeferredUpdate | null {
  if (plan.action !== 'skip') {
    return null
  }
  if (plan.reason === 'failed-before' && failure) {
    return { candidateVersion, ...failure, forceable: true }
  }
  const refusal =
    plan.reason === 'rolled-back'
      ? loftdUpdateSkipRefusal(plan, record, candidateVersion, appVersion)
      : null
  return refusal
    ? {
        candidateVersion,
        code: LOFTD_ACTIVATION_POLICY_REFUSED_CODE,
        reason: refusal,
        forceable: true
      }
    : null
}

/** Do not retry rejected/thrown incumbent updates this launch, matching SSH. Waits/policy refusals never attempted activation and record no failure. */
export function recordWslLoftdUpdateFailure(
  host: LoftdUpdateFailureHost,
  incumbentVersion: string | null,
  failure: LoftdUpdateFailure | null
): void {
  if (incumbentVersion && failure) {
    recordLoftdUpdateFailedThisLaunch(host, failure)
  }
}

export function wslLoftdDeferralFailure(deployed: {
  code: string
  reason: string
}): LoftdUpdateFailure | null {
  return isWaitingLoftdUpdateDeferral(deployed.code) ||
    deployed.code === LOFTD_ACTIVATION_POLICY_REFUSED_CODE
    ? null
    : { code: deployed.code, reason: deployed.reason }
}

/** A policy refusal over a host a newer Agent Loft runs gets its own code: an Update cannot pass it. */
export async function wslLoftdDeferralCode(
  slot: LoftdSlotOptions,
  deployed: { code: string; fullVersion: string },
  appVersion: string
): Promise<string> {
  if (deployed.code !== LOFTD_ACTIVATION_POLICY_REFUSED_CODE) {
    return deployed.code
  }
  const record = await readLoftdActivationRecord(slot).catch(() => null)
  return record && refuseLoftdHostDowngrade(record, deployed.fullVersion, appVersion)
    ? LOFTD_HOST_NEWER_DEFERRAL_CODE
    : deployed.code
}

/** The record only once the incumbent is back and no journal awaits recovery; else null. */
export async function readRestoredWslLoftdRecord(
  slot: LoftdSlotOptions,
  incumbent: string
): Promise<LoftdActivationRecord | null> {
  // Unreadable transaction state proves no restoration; preserve the rejection.
  if (await readLoftdActivationTransaction(slot).catch(() => true)) {
    return null
  }
  const record = await readLoftdActivationRecord(slot).catch(() => null)
  return record?.active === incumbent ? record : null
}

/**
 * Passing live terminals stays an Update (its admission keeps refusing a newer Agent Loft's host) and
 * passes only a counted census; only a confirmed Update anyway passes an uncounted one, and plain
 * Force defers that back to the confirm.
 */
export function wslLoftdDeployForce(
  intent: LoftdUpdateIntent,
  pastLiveTerminals: WslHostPastLiveTerminals | undefined
): LoftdUpdateForce | undefined {
  if (pastLiveTerminals) {
    return managedLoftdUpdateForce({ pastLiveTerminals })
  }
  return intent === 'force' ? 'live-terminals' : undefined
}

/** SSH's deploy policy for this intent, with the force passing live terminals implies. */
export function wslLoftdDeployPolicy(
  ...[context, appVersion, intent, pastLiveTerminals]: Parameters<typeof managedLoftdDeployPolicy>
): ReturnType<typeof managedLoftdDeployPolicy> & { force: LoftdUpdateForce | undefined } {
  return {
    ...managedLoftdDeployPolicy(context, appVersion, intent, pastLiveTerminals),
    force: wslLoftdDeployForce(intent, pastLiveTerminals)
  }
}

/** A deferred deploy as the host row shows it, with whether its census counted no chats. */
export async function wslLoftdDeferredUpdate(
  slot: LoftdSlotOptions,
  deployed: { code: string; reason: string; fullVersion: string; forceable?: true },
  appVersion: string,
  incumbent: { version: string | null; census: LoftdTerminalCensus | undefined }
): Promise<WslHostDeferredUpdate> {
  return {
    candidateVersion: deployed.fullVersion,
    code: await wslLoftdDeferralCode(slot, deployed, appVersion),
    reason: deployed.reason,
    incumbentVersion: incumbent.version,
    forceable:
      isForceableLoftdDeferral(deployed) || deployed.code === LOFTD_ACTIVATION_POLICY_REFUSED_CODE,
    // Only a counted zero lets passing live terminals proceed; older servers report no chat count.
    ...(incumbent.census?.chatSessions === 0 ? { countedNoChats: true as const } : {}),
    ...(incumbent.census?.incumbentStopped ? { incumbentStopped: true as const } : {})
  }
}
