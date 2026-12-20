import { LOFTD_HOST_APP_VERSION } from '../../managed-server/activation/loftd-host-version-admission'
import {
  getManagedLoftdFenceEnvironmentId,
  managedLoftdServerName
} from '../../../shared/remote-runtime/ssh/managed-loftd-ssh-owner'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { findLoftdMigrationSourceCutoverForTarget } from '../../persistence/migrating-loftd-catalog/cutover-journals/loftd-migration-cutover-journal'
import { abandonLoftdConversion } from '../../managed-server/migration/cutover/loftd-conversion-abandon'
import { retainLoftdMigrationSource } from '../../persistence/migrating-loftd-catalog/retained-source/loftd-migration-source-retention'
import { enableMovedLoftdAutomationsForTarget } from '../../persistence/migrating-loftd-catalog/retained-source/loftd-migration-moved-automations'
import { hasLoftdTemplate } from '../../loftd/artifact-slots/loftd-artifact-materializer'
import { isLoftdHostUnavailableFixableOnHost } from '../../loftd/diagnostics/loftd-host-unavailable'
import { managedServerUpdateDeps } from '../../ssh/host-server/managed-server-update-deps'
import { ensureLoftdManagedTunnel } from '../../managed-server/lifecycle/loftd-managed-tunnel'
import { verifyLoftdManagedServing } from '../../managed-server/lifecycle/loftd-managed-serving-verify'
import { convertSshTargetToManagedLoftd } from '../../managed-server/lifecycle/loftd-runtime-conversion'
import {
  loftdMigrationDestinationFor,
  loftdServerAutomationEnablerFor,
  loftdServerFolderCatalogFor,
  loftdServerRepositoriesFor
} from '../../managed-server/lifecycle/loftd-runtime-conversion-wiring'
import { createManagedLoftdEnvironment } from '../../managed-server/lifecycle/loftd-runtime-deployment'
import type { HostServerOnConnectDeps } from '../../ssh/host-server/ssh-host-server-on-connect'
import {
  censusSshHostRelaysBeforeSession,
  relayTerminalsOnConnect
} from '../../ssh/legacy-relay/endpoints/ssh-host-relay-terminals-on-connect'
import { requireManagedLoftdInfrastructure } from '../../managed-server/lifecycle/loftd-managed-runtime-context'
import { censusHostRelayTerminalsFor } from '../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import { setSshHostServerStatus } from '../../ssh/host-server/ssh-host-server-status'
import { trackSshHostServerEvent } from '../../ssh/host-server/ssh-host-server-telemetry'
import { knownSshHostPlatform } from '../../ssh/remote-host/ssh-host-platform-memo'
import { knownLoftdTunnelTransport } from '../../managed-server/lifecycle/loftd-tunnel-transport-memo'
import { getSshTargetRegistryStore } from '../../ssh/targets/ssh-target-registry'
import { releaseUnreachableLoftdSetup } from '../../managed-server/migration/cutover/loftd-unreachable-setup-release'
import { broadcastSshState } from './ssh-renderer-broadcast'
import { connectInFlight } from './ssh-connect-attempt-registry'
import { startLegacyRelayBridge } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-registry'
import { isBridgeableLease } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-leases'

export function hostServerOnConnectDeps(userDataPath: string): HostServerOnConnectDeps {
  const registry = getSshTargetRegistryStore()!
  const claims = registry.getLoftdRuntimeClaims()
  const store = registry.getLoftdMigrationSource()
  const appVersion = LOFTD_HOST_APP_VERSION
  const isRegistered = async (environmentId: string): Promise<boolean> =>
    (await listEnvironments(userDataPath)).some((entry) => entry.id === environmentId)
  return {
    // A fence alone may be unfinished setup; only registered servers count.
    managedEnvironmentId: async (target) => {
      const environmentId = getManagedLoftdFenceEnvironmentId(target)
      return environmentId && (await isRegistered(environmentId)) ? environmentId : null
    },
    ensureTunnel: async (environmentId) => {
      await ensureLoftdManagedTunnel(userDataPath, environmentId)
    },
    ensureServing: (environmentId) => verifyLoftdManagedServing(userDataPath, environmentId),
    retainCommittedSource: async (target) => {
      const head = findLoftdMigrationSourceCutoverForTarget(userDataPath, target.id)
      if (head?.phase !== 'destination-committed') {
        return 0
      }
      await retainLoftdMigrationSource(userDataPath, head.migrationId, store)
      // Retry what earlier connects could not reach the server to re-enable.
      const environment = (await listEnvironments(userDataPath)).find(
        (entry) => entry.id === head.destinationEnvironmentId
      )
      return environment
        ? enableMovedLoftdAutomationsForTarget(
            userDataPath,
            target.id,
            loftdServerAutomationEnablerFor(environment)
          )
        : 0
    },
    hasTemplate: hasLoftdTemplate,
    recordedUnavailable: (target) =>
      target.managedServerUnavailable?.appVersion === appVersion
        ? target.managedServerUnavailable.reason
        : null,
    recordUnavailable: (target, reason) => {
      if (!isLoftdHostUnavailableFixableOnHost(reason)) {
        registry.updateTarget(target.id, { managedServerUnavailable: { reason, appVersion } })
      }
    },
    ...managedServerUpdateDeps(userDataPath),
    isEmptyHost: (target) => {
      // An interrupted empty-host deploy passes its own claim, recorded by its provisioning intent.
      const environmentId = getManagedLoftdFenceEnvironmentId(target)
      return claims.preflight(
        target.id,
        environmentId
          ? { environmentId, recorded: target.loftdProvisioning !== undefined }
          : undefined
      ).claimable
    },
    relayTerminals: (target) =>
      relayTerminalsOnConnect({
        store,
        targetId: target.id,
        censusHost: async () =>
          censusSshHostRelaysBeforeSession(
            await requireManagedLoftdInfrastructure().connectionManager.connect(target),
            target.id
          )
      }),
    deploy: (target) =>
      createManagedLoftdEnvironment(userDataPath, {
        name: target.loftdProvisioning?.name ?? managedLoftdServerName(target),
        sshTargetId: target.id
      }),
    convert: async (target, hostProof) => {
      // COMPAT(legacy-relay-bridge): find the panes old relays still run before the tabs remount.
      if (hostProof?.bridged) {
        await startLegacyRelayBridge(target.id)
      }
      const converted = await convertSshTargetToManagedLoftd(userDataPath, {
        sshTargetId: target.id,
        name: managedLoftdServerName(target),
        // The connect's own census already answered; a conversion before any session reuses it.
        censusHost: (host) =>
          hostProof ? Promise.resolve(hostProof) : censusHostRelayTerminalsFor(host)(),
        isBridgedPaneLease: isBridgeableLease,
        // Releasing the direct session here would cancel the connect that requested conversion.
        destinationFor: loftdMigrationDestinationFor,
        serverRepositoriesFor: loftdServerRepositoriesFor,
        serverFolderCatalogFor: loftdServerFolderCatalogFor,
        serverAutomationEnablerFor: loftdServerAutomationEnablerFor
      })
      // A quiet retry's refusal is not the user's attempt, so it keeps their consent.
      const quiet = connectInFlight.get(target.id)?.quiet?.active === true
      if (converted.outcome === 'converted' || (converted.outcome === 'refused' && !quiet)) {
        // Move-anyway consent covers one attempt; retain it on failure so held-fence verification can resume.
        registry.updateTarget(target.id, { managedServerLeaveBehind: undefined })
      }
      return converted
    },
    abandonDeploy: async (target) => {
      const environmentId =
        getManagedLoftdFenceEnvironmentId(target) ??
        getManagedLoftdFenceEnvironmentId(registry.getTarget(target.id))
      if (environmentId && !(await isRegistered(environmentId))) {
        claims.release(target.id, environmentId)
        await claims.flush()
      }
    },
    hasUnfinishedConversion: (target) => {
      const head = findLoftdMigrationSourceCutoverForTarget(userDataPath, target.id)
      return (
        head !== null &&
        !head.supersedesMigrationId &&
        (head.phase === 'source-fenced' || head.phase === 'destination-staged')
      )
    },
    abandonConversion: async (target) => {
      await abandonLoftdConversion({
        userDataPath,
        store,
        claims,
        targetId: target.id,
        destinationFor: loftdMigrationDestinationFor
      })
    },
    isFencedBeforeStaging: (target) =>
      findLoftdMigrationSourceCutoverForTarget(userDataPath, target.id)?.phase === 'source-fenced',
    releaseUnreachableSetup: (target) =>
      releaseUnreachableLoftdSetup({ userDataPath, claims, targetId: target.id }),
    // Read at report time: a deploy or conversion learns the platform while the decision runs.
    report: (target, event) =>
      trackSshHostServerEvent(
        event,
        knownSshHostPlatform(target.id),
        knownLoftdTunnelTransport(target.id)
      ),
    progress: (target, phase) => {
      // Cancelled decisions keep running; their progress must not revive connection status.
      const attempt = connectInFlight.get(target.id)
      if (!attempt || attempt.quiet?.active) {
        return
      }
      setSshHostServerStatus(target.id, { kind: 'setting-up', phase })
      broadcastSshState(target.id, {
        targetId: target.id,
        status: 'connecting',
        error: null,
        reconnectAttempt: 0
      })
    }
  }
}
