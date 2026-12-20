import type { WslHostDeferredUpdate } from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import { loftLoftdContext } from '../../managed-server/install/loftd-remote-context'
import type { WslLoftdLaunch, WslLoftdDeployOptions } from './wsl-loftd-launch-contract'
/** D1/D2b/D8 reuse SSH installation, activation journals/fences and admission over wsl.exe. C5 pairs through the reported loopback port. */
import { LOFTD_HOST_APP_VERSION } from '../../managed-server/activation/loftd-host-version-admission'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { LOFTD_MANAGED_REMOTE_PORT } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import type { ServeReadiness } from '../../server/serve-readiness'
import { recoverInterruptedLoftdActivation } from '../../managed-server/activation/loftd-activation-recovery'
import { readLoftdActivationRecord } from '../../managed-server/activation/loftd-activation-record-store'
import { materializeLoftdArtifact } from '../../loftd/artifact-slots/loftd-artifact-materializer'
import type { LoftdHostTransport } from '../../managed-server/install/loftd-host-transport'
import { loftdBoundPort } from '../../managed-server/lifecycle/loftd-managed-bound-port'
import { managedLoftdSlot } from '../../managed-server/lifecycle/loftd-managed-runtime-context'
import { isWaitingLoftdUpdateDeferral } from '../../managed-server/lifecycle/loftd-managed-auto-update'
import { clearLoftdUpdateFailedThisLaunch } from '../../managed-server/lifecycle/loftd-managed-update-failure-memory'
import type { LoftdUpdateIntent } from '../../managed-server/lifecycle/loftd-managed-update-decision'
import type { LoftdActivationRecord } from '../../managed-server/activation/loftd-activation-record'
import { errorMessage } from '../../../shared/errors/error-message'
import { pruneWslLoftdVersionsUntilClean } from './wsl-loftd-version-gc-memo'
import { pruneSupersededLoftdCandidates } from '../../managed-server/lifecycle/loftd-managed-version-gc'
import { wakeAlreadyActiveLoftd } from '../../managed-server/lifecycle/loftd-already-active-wake'
import { LoftdActiveReadinessError } from '../../managed-server/activation/loftd-active-readiness'
import { WslDistroNotRunningError } from './wsl-loftd-connection-errors'
import { refuseUninstalled } from './wsl-loftd-install-refusal'
import {
  deployLoftd,
  type LoftdDeployOptions
} from '../../managed-server/install/loftd-remote-deploy'
import { isWslMoveUnderwayOnHost } from '../../persistence/moving-wsl-projects/orchestration/wsl-move-running-moves'
import { readLocalFullVersion } from '../../managed-server/install/remote-versioned-install'
import { createWslDistroHolder } from '../discovery/wsl-distro-holder'

import { defaultWslLoftdEnvironmentId, wslLoftdHostTarget } from './wsl-loftd-environment-id'
import { readWslDistroRegistryIdShared } from '../discovery/wsl-distro-registry-id'
import type { WslLoftdHostTarget } from './wsl-loftd-host-target'
import { createWslLoftdHostTransport } from './wsl-loftd-host-transport'
import { holdWslDistroWithContext } from './wsl-loftd-held-context'
import { deployWslLoftdWithOneFence } from './wsl-loftd-one-fence-deploy'
import { removeFailedFreshWslLoftdInstall } from './wsl-loftd-failed-install-removal'
import {
  probeWslActiveLoftd,
  readWslLoftdPid,
  type WslLoftdLaunchMode
} from './wsl-loftd-active-probe'
import { relaunchAsWslHost } from './wsl-loftd-host-relaunch'
import { wslLoftdConnectStateHints } from './wsl-loftd-connect-state-snapshot'
import { readWslLoftdIncumbent, type WslLoftdIncumbent } from './wsl-loftd-incumbent'
import { adoptUnrecordedWslLoftd } from './wsl-loftd-instance-adoption'
import {
  admitWslLoftdLaunch,
  readRestoredWslLoftdRecord,
  recordWslLoftdUpdateFailure,
  wslLoftdDeferredUpdate,
  wslLoftdDeferralFailure,
  wslLoftdDeployPolicy
} from './wsl-loftd-update-admission'
import { withOwnBuildLaunchEnv } from './wsl-loftd-own-build-launch-env'
import { WSL_NODE_RUNTIME_DOWNLOAD_BUDGET } from '../execution/wsl-node-runtime-download-budget'

/** Until the persisted deployment record (C7) assigns one, the environment is keyed per distro. */
export { defaultWslLoftdEnvironmentId }
const userDataPath = (): string => getAppEnvironment().getPath('userData')

export async function deployAndLaunchWslLoftd(
  distro: string,
  options: WslLoftdDeployOptions = {}
): Promise<WslLoftdLaunch> {
  const name = distro.trim()
  if (!name) {
    throw new Error('A WSL distro name is required')
  }
  const target = wslLoftdHostTarget(name, options)
  const conn = options.createTransport?.(target) ?? createWslLoftdHostTransport({ target })
  try {
    return await launchOverTransport(name, target, conn, options)
  } finally {
    conn.dispose?.()
  }
}

async function launchOverTransport(
  name: string,
  target: WslLoftdHostTarget,
  transport: LoftdHostTransport,
  options: WslLoftdDeployOptions
): Promise<WslLoftdLaunch> {
  const { signal } = options
  let ownBuildVersion: string | null = null
  // Set by the serving probe; readyLaunch reads the pid itself for any other version.
  let probed: { fullVersion: string; pid: number | null } | null = null
  const conn = withOwnBuildLaunchEnv(transport, () => ownBuildVersion)
  // Acquire a holder before launch or WSL can idle-stop orcad's distro.
  const holder = options.holder ?? createWslDistroHolder({ userDataPath: userDataPath() })
  // Read GUID alongside deploy; failure leaves the record without one.
  const distroId = (options.readRegistryId ?? readWslDistroRegistryIdShared)(name).catch(() => null)
  // No starting-distro stage: the Add boots a cold distro and says so before this; holding one never boots it.
  const first = await holdWslDistroWithContext(name, target, conn, holder, options)
  const { connectState, launchIdentity } = first
  let context = first.context
  const hints = wslLoftdConnectStateHints(connectState, context.activationRecord)
  let slot = managedLoftdSlot(context, LOFTD_MANAGED_REMOTE_PORT, signal)
  // The connect snapshot read the new root; a 1.7.x install is checked in its own.
  const recovery = await recoverInterruptedLoftdActivation(
    slot,
    context.hostLayout === 'legacy' ? undefined : (connectState ?? undefined)
  )
  if (recovery.outcome === 'pending' || recovery.outcome === 'refused') {
    throw new Error(recovery.reason)
  }
  if (recovery.outcome === 'recovered') {
    context = { ...context, activationRecord: await readLoftdActivationRecord(slot) }
  }
  // Adopt unrecorded orcad before deploy/wake or its instance lock blocks launch.
  const adoption = await adoptUnrecordedWslLoftd(
    slot,
    context.activationRecord,
    undefined,
    hints.instanceLock(context.activationRecord)
  )
  if (adoption.outcome === 'adopted') {
    context = { ...context, activationRecord: adoption.record }
  }
  await refuseUninstalled(name, options, holder, launchIdentity, context)
  options.onStage?.('installing-server')
  const localLoftdDir = await materializeLoftdArtifact(context.serverTarget, {
    signal,
    trustVerificationRecord: true,
    ...(options.templateDir ? { templateDir: options.templateDir } : {})
  })
  const appVersion = LOFTD_HOST_APP_VERSION
  const candidateVersion = readLocalFullVersion(localLoftdDir)
  ownBuildVersion = candidateVersion
  const failureHost = { kind: 'wsl', id: target.id } as const
  const intent = options.intent ?? 'connect'
  const admit = (record: LoftdActivationRecord, admitIntent: LoftdUpdateIntent) =>
    admitWslLoftdLaunch(
      {
        slot,
        record,
        candidateVersion,
        appVersion,
        host: failureHost,
        intent: admitIntent,
        moveRunning: isWslMoveUnderwayOnHost(userDataPath(), name)
      },
      name,
      readyLaunch
    )
  const admitted = await admit(context.activationRecord, intent)
  if ('outcome' in admitted) {
    return admitted
  }
  context = { ...context, activationRecord: admitted }
  const incumbentVersion = context.activationRecord.active
  // Only version changes need incumbent census; same-version connects deploy as no-ops.
  const incumbent: WslLoftdIncumbent | null =
    incumbentVersion && incumbentVersion !== candidateVersion
      ? await (options.readIncumbent ?? readWslLoftdIncumbent)({
          context,
          slot,
          paired: options.pairedOffer ?? null,
          candidateVersion
        })
      : null
  const deployOnce = (extra: Partial<LoftdDeployOptions>) =>
    deployLoftd({
      ...slot,
      conn,
      localLoftdDir,
      target: context.serverTarget,
      ...wslLoftdDeployPolicy(context, appVersion, intent, options.pastLiveTerminals),
      ...(incumbent
        ? {
            census: incumbent.census,
            recountCensus: incumbent.recount,
            releaseIncumbentAdmission: incumbent.releaseAdmission
          }
        : {}),
      appVersion,
      recordedNodeRuntimeProbe: true,
      localWslHost: true,
      nodeRuntimeDownload: WSL_NODE_RUNTIME_DOWNLOAD_BUDGET,
      onInstallLockWait: options.onInstallLockWait,
      ...extra
    }).catch((error: unknown) => {
      if (!signal?.aborted) {
        recordWslLoftdUpdateFailure(failureHost, incumbentVersion, {
          code: 'loftd_update_failed',
          reason: errorMessage(error)
        })
      }
      throw error
    })
  const { deployed, woken } = await deployWslLoftdWithOneFence(
    slot,
    deployOnce,
    hints.deployPreRead(context.activationRecord)
  )
  if (deployed.outcome === 'installed-not-activated') {
    await removeFailedFreshWslLoftdInstall(slot, deployed)
    const failure = wslLoftdDeferralFailure(deployed)
    recordWslLoftdUpdateFailure(failureHost, incumbentVersion, failure)
    const restored =
      incumbentVersion && failure ? await readRestoredWslLoftdRecord(slot, incumbentVersion) : null
    if (restored) {
      // After rollback proof, serve the restored incumbent on this connect too.
      const retried = await admit(restored, 'connect')
      if ('outcome' in retried) {
        return retried
      }
    }
    const deferredUpdate = await wslLoftdDeferredUpdate(slot, deployed, appVersion, {
      version: incumbentVersion,
      census: incumbent?.census
    })
    // Live-terminal deferrals keep the incumbent serving until Update/Force.
    if (
      incumbentVersion &&
      incumbent?.readiness &&
      isWaitingLoftdUpdateDeferral(deployed.code) &&
      // Another client may have activated since census; refuse stale incumbent assumptions.
      (await readLoftdActivationRecord(slot)).active === incumbentVersion
    ) {
      const serving = {
        fullVersion: incumbentVersion,
        readiness: incumbent.readiness
      }
      await pruneSupersededLoftdCandidates(slot, context.serverTarget, deployed.fullVersion)
      return { ...(await readyLaunch(serving)), deferredUpdate }
    }
    return { outcome: 'deferred', distro: name, ...deferredUpdate }
  }
  clearLoftdUpdateFailedThisLaunch(failureHost)
  if (context.hostLayout === 'legacy') {
    context = await loftLoftdContext(context, signal)
    slot = managedLoftdSlot(context, LOFTD_MANAGED_REMOTE_PORT, signal)
  }
  options.onStage?.('connecting')
  // A holder, not a let: control flow would not see the probe closure set it.
  const launch: { mode: WslLoftdLaunchMode } = { mode: 'unknown' }
  const probe = async () => {
    const answer = await probeWslActiveLoftd(context, localLoftdDir, deployed.fullVersion, signal)
    probed = { fullVersion: deployed.fullVersion, pid: answer.pid }
    launch.mode = answer.launch
    return answer.readiness
  }
  let notWslHost: WslHostDeferredUpdate | null = null
  let readiness: ServeReadiness
  if (deployed.outcome === 'already-active') {
    // A stopped distro ended the active slot with it; the one-fence deploy already woke it.
    await (woken ? null : wakeAlreadyActiveLoftd(slot))
    // Why once more: on a distro still booting, the orcad the wake saw serving can exit before
    // the probe; that is a stopped slot to start, not a failed connect.
    readiness = await probe().catch(async (error: unknown) => {
      if (!(error instanceof LoftdActiveReadinessError) || error.verdict !== 'exited') {
        throw error
      }
      // A `wsl --shutdown` during a no-boot connect must not be undone by this second wake.
      if (options.requireRunning && !(await options.requireRunning())) {
        throw new WslDistroNotRunningError(name)
      }
      await wakeAlreadyActiveLoftd(slot)
      return probe()
    })
    // Started without the WSL host marker (#43632): restart it as one when no terminal or chat runs.
    if (launch.mode === 'other') {
      const relaunch = await relaunchAsWslHost({
        environmentId: target.id,
        context,
        slot,
        fullVersion: deployed.fullVersion,
        paired: options.pairedOffer ?? null,
        moveRunning: isWslMoveUnderwayOnHost(userDataPath(), name),
        readIncumbent: options.readIncumbent,
        reprobe: async () => ({ readiness: await probe(), launch: launch.mode })
      })
      if (!relaunch.ready) {
        return { outcome: 'deferred', distro: name, ...relaunch.deferredUpdate }
      }
      readiness = relaunch.readiness ?? readiness
      notWslHost = relaunch.deferredUpdate
    }
  } else {
    readiness = await probe()
  }
  await pruneWslLoftdVersionsUntilClean(target.id, {
    slot,
    serverTarget: context.serverTarget,
    activeVersion: deployed.fullVersion,
    readiness
  })
  const ready = await readyLaunch({ fullVersion: deployed.fullVersion, readiness })
  return notWslHost ? { ...ready, deferredUpdate: notWslHost } : ready

  async function readyLaunch(serving: {
    fullVersion: string
    readiness: ServeReadiness
  }): Promise<Extract<WslLoftdLaunch, { outcome: 'ready' }>> {
    // The serving probe already read it; an admission that serves an incumbent did not.
    const pid =
      probed?.fullVersion === serving.fullVersion
        ? probed.pid
        : await readWslLoftdPid(context, serving.fullVersion, signal)
    return {
      outcome: 'ready',
      distro: name,
      distroId: await distroId,
      port: loftdBoundPort(serving.readiness) ?? LOFTD_MANAGED_REMOTE_PORT,
      fullVersion: serving.fullVersion,
      pid,
      readiness: serving.readiness,
      ...launchIdentity,
      ...(adoption.outcome === 'adopted'
        ? { adoptedInstance: { version: adoption.version, pid: adoption.pid } }
        : {})
    }
  }
}
