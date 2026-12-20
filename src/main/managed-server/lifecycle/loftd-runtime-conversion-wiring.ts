import { encodePairingOffer } from '../../../shared/remote-runtime/pairing/pairing'
import {
  getPreferredPairingOffer,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { disconnectRegisteredSshTarget } from '../../ipc/ssh/ssh-session-teardown'
import type { LoftdMigrationDestinationCatalog } from '../migration/cutover/loftd-migration-cutover-coordinator'
import {
  abortRemoteLoftdMigrationCatalog,
  commitRemoteLoftdMigrationCatalog,
  readRemoteLoftdMigrationCatalogState,
  stageRemoteLoftdMigrationCatalog
} from '../migration/catalog/loftd-migration-catalog-client'
import {
  listRemoteLoftdRepositories,
  type LoftdServerRepository
} from '../migration/linking/loftd-server-repositories'
import {
  stageRemoteLoftdMigrationBlobChunk,
  stageRemoteLoftdMigrationSnapshotChunk
} from '../migration/transfers/loftd-migration-chunk-client'
import { readRemoteLoftdMigrationCapabilities } from '../migration/catalog/loftd-migration-capabilities-client'
import { abortRemoteLoftdMigrationCatalogByReference } from '../migration/catalog/loftd-migration-catalog-reference-client'
import {
  enableRemoteLoftdAutomation,
  type EnableServerAutomation
} from '../../persistence/migrating-loftd-catalog/retained-source/loftd-migration-moved-automations'
import { censusHostRelayTerminalsFor } from '../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import { isBridgeableLease } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-leases'
import type { LoftdManagedConversionArgs } from './loftd-runtime-conversion'

import {
  listRemoteLoftdFolderCatalog,
  type LoftdServerFolderCatalog
} from '../migration/linking/loftd-server-folder-workspaces'

export function loftdMigrationDestinationFor(
  environment: KnownRuntimeEnvironment
): LoftdMigrationDestinationCatalog {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  const options = environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  return {
    readState: (manifest) => readRemoteLoftdMigrationCatalogState(pairingCode, manifest, options),
    stage: (manifest) => stageRemoteLoftdMigrationCatalog(pairingCode, manifest, options),
    commit: (manifest) => commitRemoteLoftdMigrationCatalog(pairingCode, manifest, options),
    abort: (manifest) => abortRemoteLoftdMigrationCatalog(pairingCode, manifest, options),
    abortByReference: (manifest) =>
      abortRemoteLoftdMigrationCatalogByReference(pairingCode, manifest, options),
    stageChunk: (request) => stageRemoteLoftdMigrationSnapshotChunk(pairingCode, request, options),
    readCapabilities: () => readRemoteLoftdMigrationCapabilities(pairingCode, options),
    stageBlobChunk: (request) => stageRemoteLoftdMigrationBlobChunk(pairingCode, request, options)
  }
}

export function loftdServerRepositoriesFor(
  environment: KnownRuntimeEnvironment
): Promise<LoftdServerRepository[]> {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  return listRemoteLoftdRepositories(
    pairingCode,
    environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  )
}

export function loftdServerFolderCatalogFor(
  environment: KnownRuntimeEnvironment
): Promise<LoftdServerFolderCatalog> {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  return listRemoteLoftdFolderCatalog(
    pairingCode,
    environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  )
}

export function loftdServerAutomationEnablerFor(
  environment: KnownRuntimeEnvironment
): EnableServerAutomation {
  const pairingCode = encodePairingOffer(getPreferredPairingOffer(environment))
  const options = environment.runtimeId ? { expectedRuntimeId: environment.runtimeId } : {}
  return (automation) => enableRemoteLoftdAutomation(pairingCode, automation, options)
}

export function conversionCollaborators(): Pick<
  LoftdManagedConversionArgs,
  | 'destinationFor'
  | 'serverRepositoriesFor'
  | 'serverFolderCatalogFor'
  | 'serverAutomationEnablerFor'
  | 'censusHost'
  | 'isBridgedPaneLease'
  | 'releaseDirectSession'
> {
  return {
    destinationFor: loftdMigrationDestinationFor,
    serverRepositoriesFor: loftdServerRepositoriesFor,
    serverFolderCatalogFor: loftdServerFolderCatalogFor,
    serverAutomationEnablerFor: loftdServerAutomationEnablerFor,
    censusHost: (target) => censusHostRelayTerminalsFor(target)(),
    isBridgedPaneLease: isBridgeableLease,
    releaseDirectSession: disconnectRegisteredSshTarget
  }
}
