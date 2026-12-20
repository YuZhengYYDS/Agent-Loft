import { LOFTD_MIGRATION_SSH_RELAY_SOURCE_KIND } from '../../../shared/loftd-migration/loftd-migration-source-kind'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { collectLoftdMigrationSourceCatalog } from '../../persistence/migrating-loftd-catalog/source/catalog/loftd-source-catalog'
import type { Store } from '../../persistence/loading-store/store'
import { createLoftdMigrationManifest } from '../../persistence/migrating-loftd-catalog/source/catalog/loftd-migration-manifest-export'
import { IDENTITY_LOFTD_MIGRATION_PATH_REWRITER } from '../../persistence/migrating-loftd-catalog/path-rewrite/loftd-migration-path-rewrite'
import type {
  LoftdMigrationSource,
  LoftdMigrationSourceCutoverPort
} from '../../managed-server/migration/cutover/loftd-migration-source'
import { assertLoftdMigrationSourceUnchanged } from './loftd-migration-source-assertions'
import {
  fenceLoftdMigrationSource,
  releaseLoftdMigrationFence,
  resolveLoftdMigrationFence
} from './loftd-migration-source-fence'
import {
  assessLoftdMigrationTerminals,
  retireProvenExitedLeases,
  type CensusHostRelayTerminals
} from './loftd-migration-terminal-gate'
import type { SshTargetLoftdClaims } from '../targets/ssh-target-loftd-claims'
import type { LoftdMigrationPreflightStore } from '../targets/ssh-target-loftd-preflight'
import type { LoftdMigrationPaneLeasePredicate } from './loftd-migration-bridged-panes'

type SshRelayCutoverDeps = {
  userDataPath: string
  store: LoftdMigrationPreflightStore
  claims: SshTargetLoftdClaims
  /** Rebuild copied stores for every check so later edits remain visible. */
  freshSource?: () => LoftdMigrationPreflightStore
  signal?: AbortSignal
}

export function sshRelayMigrationCutoverPort(
  deps: SshRelayCutoverDeps
): LoftdMigrationSourceCutoverPort {
  return {
    verifyFence: (cutover) =>
      assertLoftdMigrationSourceUnchanged(
        { userDataPath: deps.userDataPath, store: deps.freshSource?.() ?? deps.store },
        cutover
      ),
    releaseFence: (cutover) => releaseLoftdMigrationFence(deps, cutover)
  }
}

export function createSshRelayMigrationSource(
  deps: SshRelayCutoverDeps & {
    store: LoftdMigrationPreflightStore &
      Pick<Store, 'getSshRemotePtyLeases' | 'markSshRemotePtyLease'>
    target: SshTarget
    /** Every relay endpoint on the host's account; without it exit can never be proven. */
    censusHost?: CensusHostRelayTerminals | null
    isBridgedPaneLease?: LoftdMigrationPaneLeasePredicate
  }
): LoftdMigrationSource {
  const { userDataPath, store, target } = deps
  return {
    ...sshRelayMigrationCutoverPort(deps),
    kind: LOFTD_MIGRATION_SSH_RELAY_SOURCE_KIND,
    journalKey: target.id,
    collectCatalog: () => collectLoftdMigrationSourceCatalog(store, target),
    exportManifest: (options = {}) =>
      createLoftdMigrationManifest(store, target, {
        ...options,
        rewrite: IDENTITY_LOFTD_MIGRATION_PATH_REWRITER
      }),
    assessTerminals: () => assessLoftdMigrationTerminals(store, target.id, deps.censusHost),
    retireProvenExitedTerminals: (proof) => retireProvenExitedLeases(store, target.id, proof),
    resolveFence: () => resolveLoftdMigrationFence(userDataPath, target),
    acquireFence: (args) =>
      fenceLoftdMigrationSource({
        userDataPath,
        store,
        claims: deps.claims,
        targetId: target.id,
        isBridgedPaneLease: deps.isBridgedPaneLease,
        ...args
      })
  }
}
