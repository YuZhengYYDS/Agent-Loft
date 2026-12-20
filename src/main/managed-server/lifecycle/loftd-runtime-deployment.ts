// Target claims preserve environment identity so interrupted deploys resume the same registration.
import { loftdManagedRemotePort } from './loftd-managed-remote-port'
import { LOFTD_HOST_APP_VERSION } from '../activation/loftd-host-version-admission'
import { randomUUID } from 'node:crypto'
import { assertRuntimeEnvironmentNotReconciling } from '../../../shared/remote-runtime/host-catalog/runtime-environment-reconciliation-record'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { addManagedLoftdEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-managed-loftd-store'
import {
  getLoftdSshDeployment,
  redactRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  type LoftdManagedDeferral,
  type LoftdManagedDeployResult
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { getManagedLoftdFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-loftd-ssh-owner'
import { runTargetLifecycle } from '../../ipc/ssh/ssh-target-lifecycle-queue'
import { materializeLoftdArtifact } from '../../loftd/artifact-slots/loftd-artifact-materializer'
import {
  closeLoftdManagedTunnel,
  ensureLoftdManagedTunnel,
  startLoftdManagedTunnel
} from './loftd-managed-tunnel'
import { recoverInterruptedLoftdActivation } from '../activation/loftd-activation-recovery'
import { wakeAlreadyActiveLoftd } from './loftd-already-active-wake'
import { readLoftdActivationRecord } from '../activation/loftd-activation-record-store'
import {
  loftLoftdContext,
  resolveLoftdRemoteContext,
  type LoftdRemoteContext
} from '../install/loftd-remote-context'
import { deployLoftd } from '../install/loftd-remote-deploy'
import { holdWslForSshUpgrade } from '../../wsl/execution/wsl-ssh-upgrade-hold'
import {
  adoptRunningLoftdVersion,
  type LoftdRunningAdoption
} from '../activation/loftd-running-version-adoption'
import { readLocalFullVersion } from '../install/remote-versioned-install'

import { LOFTD_ACTIVATION_POLICY_REFUSED_CODE } from '../activation/loftd-installed-activation'
import { pruneManagedLoftdVersions } from './loftd-managed-version-gc'
import { tunneledLoftdPairingCode } from './loftd-tunneled-pairing'
import { resolveLoftdMigrationFence } from '../../ssh/migration-source/loftd-migration-source-fence'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { findCollidingEnvironmentName } from '../../../shared/remote-runtime/host-catalog/runtime-environment-name-collision'
import { deployedLoftdTunnelChecks } from './loftd-managed-tunnel-identity'
import {
  isForceableLoftdDeferral,
  managedLoftdDeployPolicy,
  managedLoftdSlot,
  probeManagedLoftdReadiness,
  requireManagedLoftdInfrastructure
} from './loftd-managed-runtime-context'

export async function createManagedLoftdEnvironment(
  userDataPath: string,
  args: {
    name: string
    sshTargetId: string
    force?: boolean
    signal?: AbortSignal
    migration?: boolean
  }
): Promise<LoftdManagedDeployResult> {
  return runTargetLifecycle(args.sshTargetId, async () => {
    const { connectionManager, targetStore, claims } = requireManagedLoftdInfrastructure()
    const environmentId =
      getManagedLoftdFenceEnvironmentId(targetStore.getTarget(args.sshTargetId)) ?? randomUUID()
    // Duplicate/name checks before an add: a crash-zeroed list (#18766) must read as empty here.
    const environments = await listEnvironments(userDataPath, { recoverBlankStore: true })
    const registered = environments.find((entry) => entry.id === environmentId)
    if (registered) {
      assertRuntimeEnvironmentNotReconciling(registered)
      if (getLoftdSshDeployment(registered)?.sshTargetId !== args.sshTargetId) {
        throw new Error('The SSH target is owned by a server that is not deployed on it.')
      }
    }
    const namesake = findCollidingEnvironmentName(
      environments.filter((entry) => entry.id !== environmentId),
      args.name
    )
    if (namesake) {
      throw new Error(`A server named "${namesake.name}" already exists.`)
    }
    const current = targetStore.getTarget(args.sshTargetId)
    if (args.migration) {
      assertMigrationFence(userDataPath, current, environmentId, args.name)
    }
    const claimed = claims.claim(args.sshTargetId, environmentId, {
      ...(args.migration ? {} : { deployName: args.name }),
      ownerRecorded:
        Boolean(args.migration) || Boolean(current?.loftdProvisioning) || Boolean(registered)
    })
    await claims.flush(args.signal)
    const targetGeneration = claimed.generation
    if (targetGeneration === undefined) {
      throw new Error(
        'The SSH registration for this host’s Agent Loft server has no durable generation.'
      )
    }
    if (registered && getLoftdSshDeployment(registered)?.sshTargetGeneration !== targetGeneration) {
      throw new Error(
        'The saved Agent Loft server for this host has a stale SSH target generation.'
      )
    }
    let environmentRegistered = false
    try {
      const connection = await connectionManager.connect(claimed)
      let context = await resolveLoftdRemoteContext(claimed, connection, args.signal)
      const slot = managedLoftdSlot(context, loftdManagedRemotePort(), args.signal)
      const recovery = await recoverInterruptedLoftdActivation(slot)
      if (recovery.outcome === 'pending' || recovery.outcome === 'refused') {
        throw new Error(recovery.reason)
      }
      if (recovery.outcome === 'recovered') {
        context = { ...context, activationRecord: await readLoftdActivationRecord(slot) }
      }
      if (registered) {
        environmentRegistered = true
        const current = await ensureLoftdManagedTunnel(userDataPath, registered.id)
        const activeVersion = context.activationRecord.active
        if (!activeVersion) {
          throw new Error('This host’s Agent Loft server has no active runtime version.')
        }
        return {
          outcome: 'already-current',
          environment: redactRuntimeEnvironment(current),
          activeVersion
        }
      }
      const localLoftdDir = await materializeLoftdArtifact(context.serverTarget, {
        signal: args.signal
      })
      // Adopt before upload: only the paired incumbent can count terminals; redeploy would defer.
      const localVersion = readLocalFullVersion(localLoftdDir)
      const adopted = args.force
        ? null
        : await adoptRunningLoftdVersion(slot, context.activationRecord, localVersion)
      const { active } = context.activationRecord
      if (!adopted && !args.force && active && active !== localVersion) {
        // Wake may observe a peer's changed record; census admission must use that same record.
        context = { ...context, activationRecord: await readLoftdActivationRecord(slot) }
      }
      const serving: DeployedLoftd | LoftdManagedDeferral =
        adopted ??
        (await deployOwnLoftd(context, { ...slot, conn: connection }, localLoftdDir, args))
      if ('outcome' in serving) {
        return serving
      }
      // Read the bound port: the preferred port may belong to another host process.
      const tunnel = deployedLoftdTunnelChecks(serving.readiness, serving.reprobe)
      const localPort = await startLoftdManagedTunnel(
        environmentId,
        claimed,
        connection,
        tunnel.remotePort,
        { ...tunnel, preferredPort: loftdManagedRemotePort() }
      )
      const environment = await addManagedLoftdEnvironment(userDataPath, {
        id: environmentId,
        name: args.name,
        pairingCode: tunneledLoftdPairingCode(tunnel.readiness(), localPort),
        loftdDeployment: {
          sshTargetId: claimed.id,
          sshTargetGeneration: targetGeneration,
          localPort,
          remotePort: loftdManagedRemotePort()
        }
      })
      environmentRegistered = true
      return {
        outcome: serving.created ? 'created' : 'already-current',
        environment: redactRuntimeEnvironment(environment),
        activeVersion: serving.version
      }
    } finally {
      if (!environmentRegistered) {
        await closeLoftdManagedTunnel(environmentId).catch(() => undefined)
      }
    }
  })
}

type DeployedLoftd = LoftdRunningAdoption & { created?: true }

async function deployOwnLoftd(
  context: LoftdRemoteContext<SshTarget>,
  slot: ReturnType<typeof managedLoftdSlot>,
  localLoftdDir: string,
  args: { force?: boolean; signal?: AbortSignal }
): Promise<DeployedLoftd | LoftdManagedDeferral> {
  // Windows can idle out a loopback WSL distro mid-upload; keep it running for this deploy.
  const hold = await holdWslForSshUpgrade(context, args.signal)
  try {
    return await deployHeldLoftd(context, slot, localLoftdDir, args)
  } finally {
    hold?.release()
  }
}

async function deployHeldLoftd(
  heldContext: LoftdRemoteContext<SshTarget>,
  heldSlot: ReturnType<typeof managedLoftdSlot>,
  localLoftdDir: string,
  args: { force?: boolean; signal?: AbortSignal }
): Promise<DeployedLoftd | LoftdManagedDeferral> {
  const appVersion = LOFTD_HOST_APP_VERSION
  const deployResult = await deployLoftd({
    ...heldSlot,
    localLoftdDir,
    target: heldContext.serverTarget,
    ...managedLoftdDeployPolicy(heldContext, appVersion, args.force ? 'force' : 'connect'),
    force: args.force,
    appVersion
  })
  const context =
    deployResult.outcome === 'installed-not-activated'
      ? heldContext
      : await loftLoftdContext(heldContext, heldSlot.signal)
  const slot =
    context === heldContext ? heldSlot : managedLoftdSlot(context, heldSlot.port, heldSlot.signal)
  if (deployResult.outcome === 'installed-not-activated') {
    return {
      outcome: 'deferred',
      candidateVersion: deployResult.fullVersion,
      code: deployResult.code,
      reason: deployResult.reason,
      forceable:
        isForceableLoftdDeferral(deployResult) ||
        deployResult.code === LOFTD_ACTIVATION_POLICY_REFUSED_CODE
    }
  }
  if (deployResult.outcome === 'already-active') {
    await wakeAlreadyActiveLoftd(slot)
  }
  const reprobe = () =>
    probeManagedLoftdReadiness(context, localLoftdDir, deployResult.fullVersion, args.signal)
  const readiness = await reprobe()
  await pruneManagedLoftdVersions({
    slot,
    serverTarget: context.serverTarget,
    activeVersion: deployResult.fullVersion,
    readiness
  })
  return {
    version: deployResult.fullVersion,
    readiness,
    reprobe,
    ...(deployResult.outcome === 'already-active' ? {} : { created: true as const })
  }
}

function assertMigrationFence(
  userDataPath: string,
  target: SshTarget | undefined,
  environmentId: string,
  name: string
): void {
  const fence = target ? resolveLoftdMigrationFence(userDataPath, target) : null
  if (
    fence?.state !== 'fenced' ||
    fence.cutover.destinationEnvironmentId !== environmentId ||
    fence.cutover.destinationName !== name
  ) {
    throw new Error('loftd_migration_fence_required')
  }
}
