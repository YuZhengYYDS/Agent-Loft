import { LOFTD_HOST_APP_VERSION } from '../activation/loftd-host-version-admission'
import { redactRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type {
  LoftdManagedDeployResult,
  LoftdManagedPastLiveTerminals
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'

import { materializeLoftdArtifact } from '../../loftd/artifact-slots/loftd-artifact-materializer'
import { holdWslForSshUpgrade } from '../../wsl/execution/wsl-ssh-upgrade-hold'
import { wakeAlreadyActiveLoftd } from './loftd-already-active-wake'
import {
  clearManagedLoftdUpdateDeferral,
  recordManagedLoftdUpdateDeferral
} from './loftd-managed-update-deferrals'

import {
  isForceableLoftdDeferral,
  managedLoftdSlot,
  probeManagedLoftdReadiness,
  resolveLinkedLoftdContext
} from './loftd-managed-runtime-context'

import type { requireManagedLoftdEnvironment } from './loftd-managed-runtime-context'

import { loftLoftdContext, type LoftdRemoteContext } from '../install/loftd-remote-context'
import { deployLoftd } from '../install/loftd-remote-deploy'
import type { LoftdDeployOptions } from '../install/loftd-remote-deploy'
import type { LoftdUpdateForce } from '../activation/loftd-update-plan'
import { LOFTD_ACTIVATION_POLICY_REFUSED_CODE } from '../activation/loftd-installed-activation'
import {
  pruneManagedLoftdVersions,
  pruneSupersededLoftdCandidates
} from './loftd-managed-version-gc'

import { clearLoftdUpdateFailedThisLaunch } from './loftd-managed-update-failure-memory'
import {
  admitConfirmedIncumbent,
  admitLoftdRecordForIntent,
  managedLoftdUpdateForce
} from './loftd-managed-update-decision'
import { collectManagedTerminalCensus } from './loftd-terminal-census-client'
import { updateTerminalCounts } from '../activation/loftd-fenced-stop'
import { refreshMaintainedLoftdPairing } from './loftd-maintenance-pairing-refresh'
import type { LifecycleArgs } from './loftd-managed-lifecycle'
import { withManagedLoftdLifecycle, followLaunchedServerPort } from './loftd-managed-lifecycle'

export async function updateManagedLoftdEnvironment(
  userDataPath: string,
  args: LifecycleArgs & {
    force?: boolean
    pastLiveTerminals?: LoftdManagedPastLiveTerminals
    endInProcessTerminals?: boolean
  }
): Promise<LoftdManagedDeployResult> {
  const { pastLiveTerminals } = args
  // Update anyway keeps Update's version admission even if a caller also passed force.
  const intent = args.force && !pastLiveTerminals ? 'force' : 'update'
  return await withManagedLoftdLifecycle(userDataPath, args.selector, async (managed) => {
    const admitIntent = admitLoftdRecordForIntent(intent, LOFTD_HOST_APP_VERSION)
    // Checked under the host fence: another desktop may have activated a build since the confirm.
    const admitRecord: NonNullable<LoftdDeployOptions['admitRecord']> = pastLiveTerminals
      ? admitConfirmedIncumbent(admitIntent, pastLiveTerminals.incumbentVersion)
      : admitIntent
    // A confirmed uncounted census needs full force, which still requires proof no daemon is running.
    const force = managedLoftdUpdateForce(args)
    const result = await runManagedLoftdUpdate(
      userDataPath,
      managed,
      await resolveLinkedLoftdContext(managed.environment, managed.deployment, args.signal),
      { signal: args.signal, force, admitRecord }
    )
    // A completed manual update clears automatic failure suppression; deferred attempts do not.
    if (result.outcome !== 'deferred') {
      clearLoftdUpdateFailedThisLaunch({ kind: 'ssh', id: managed.deployment.sshTargetId })
    }
    return result
  })
}

export async function runManagedLoftdUpdate(
  userDataPath: string,
  { environment, deployment }: Awaited<ReturnType<typeof requireManagedLoftdEnvironment>>,
  context: LoftdRemoteContext,
  args: {
    force?: LoftdUpdateForce
    signal?: AbortSignal
    localLoftdDir?: string
    admitRecord?: LoftdDeployOptions['admitRecord']
  }
): Promise<LoftdManagedDeployResult> {
  const { signal } = args
  // Windows can idle out a loopback WSL distro mid-upload; keep it running for this update.
  const hold = await holdWslForSshUpgrade(context, signal)
  try {
    signal?.throwIfAborted()
    const { countFirst, ...recount } = updateTerminalCounts((options) =>
      collectManagedTerminalCensus(
        userDataPath,
        environment,
        context.activationRecord,
        undefined,
        options
      )
    )
    const census = await countFirst()
    const localLoftdDir =
      args.localLoftdDir ?? (await materializeLoftdArtifact(context.serverTarget, { signal }))
    const heldSlot = managedLoftdSlot(context, deployment.remotePort, signal)
    const result = await deployLoftd({
      ...heldSlot,
      localLoftdDir,
      target: context.serverTarget,
      census,
      ...recount,
      censusRecord: context.activationRecord,
      force: args.force,
      appVersion: LOFTD_HOST_APP_VERSION,
      ...(args.admitRecord ? { admitRecord: args.admitRecord } : {})
    })
    if (result.outcome === 'installed-not-activated') {
      const deferral = {
        outcome: 'deferred' as const,
        candidateVersion: result.fullVersion,
        code: result.code,
        reason: result.reason,
        // Force may override policy deferrals, including a newer host build.
        forceable:
          isForceableLoftdDeferral(result) || result.code === LOFTD_ACTIVATION_POLICY_REFUSED_CODE
      }
      // Policy refusal is final for this host, not a transient update to retry.
      if (result.code !== LOFTD_ACTIVATION_POLICY_REFUSED_CODE) {
        recordManagedLoftdUpdateDeferral(environment.id, deferral, context.activationRecord)
      }
      await pruneSupersededLoftdCandidates(heldSlot, context.serverTarget, result.fullVersion)
      return deferral
    }
    const crossed = await loftLoftdContext(context, signal)
    const slot =
      crossed === context ? heldSlot : managedLoftdSlot(crossed, deployment.remotePort, signal)
    clearManagedLoftdUpdateDeferral(environment.id)
    const alreadyActive = result.outcome === 'already-active'
    const managed = { environmentId: environment.id, hostLabel: crossed.target.label }
    const started = alreadyActive && (await wakeAlreadyActiveLoftd(slot, managed))
    const readiness = await probeManagedLoftdReadiness(
      crossed,
      localLoftdDir,
      result.fullVersion,
      signal
    )
    await pruneManagedLoftdVersions({
      slot,
      serverTarget: crossed.serverTarget,
      activeVersion: result.fullVersion,
      readiness
    })
    const updated = await refreshMaintainedLoftdPairing(userDataPath, environment.id, readiness)
    if (started || result.outcome !== 'already-active') {
      await followLaunchedServerPort(userDataPath, environment.id)
    }
    return {
      outcome: result.outcome === 'already-active' ? 'already-current' : 'updated',
      environment: redactRuntimeEnvironment(updated),
      activeVersion: result.fullVersion
    }
  } finally {
    hold?.release()
  }
}
