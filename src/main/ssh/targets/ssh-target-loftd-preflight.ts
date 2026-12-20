/** Read-only export preflight: catalog rows and representable dormant state can migrate; ownership, live leases and untransferred dependencies block. */
import { isLiveSshPtyLease } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../persistence/loading-store/store'
import type {
  LoftdMigrationBlocker,
  LoftdMigrationPreflight
} from '../../../shared/loftd-migration/loftd-migration-preflight'
import {
  createLoftdMigrationManifest,
  type LoftdMigrationExportStore
} from '../../persistence/migrating-loftd-catalog/source/catalog/loftd-migration-manifest-export'
import {
  collectTargetCatalogBlockers,
  resolveLoftdPreflightTarget
} from './ssh-target-loftd-claims'
import { collectUntransferredDependentBlockers } from './ssh-target-loftd-dependents'
import {
  preservesLoftdMigrationBridgedPanes,
  type LoftdMigrationPaneLeasePredicate
} from '../migration-source/loftd-migration-bridged-panes'

export type LoftdMigrationPreflightStore = LoftdMigrationExportStore &
  Pick<
    Store,
    'getSshTarget' | 'getSshRemotePtyLeases' | 'inspectLoftdMigrationUntransferredDependencies'
  >

/** `owner` passes the environment's own fence only when its migration journal is on disk. */
export function preflightLoftdMigrationExport(
  store: LoftdMigrationPreflightStore,
  targetId: string,
  owner?: { environmentId: string; recorded: boolean },
  /** COMPAT(legacy-relay-bridge): leases a bridged proof left running for the bridge. */
  bridgedPtyIds: readonly string[] = []
): LoftdMigrationPreflight {
  const resolved = resolveLoftdPreflightTarget(store, targetId, owner)
  if ('result' in resolved) {
    return resolved.result
  }
  const { target } = resolved
  const blockers: LoftdMigrationBlocker[] = [...collectTargetCatalogBlockers(store, target)]
  const terminalLeases = store
    .getSshRemotePtyLeases(targetId)
    .filter((lease) => isLiveSshPtyLease(lease) && !bridgedPtyIds.includes(lease.ptyId))
    .map(({ ptyId, worktreeId, tabId, leafId, state, updatedAt }) => ({
      ptyId,
      worktreeId,
      tabId,
      leafId,
      state,
      updatedAt
    }))
  if (terminalLeases.length > 0) {
    // A relay PTY cannot move to orcad; its work must finish first.
    blockers.push({
      code: 'loftd_migration_direct_ssh_terminal_leases',
      category: 'live-or-unverifiable',
      terminalLeases
    })
  }
  blockers.push(
    ...collectUntransferredDependentBlockers(store, createLoftdMigrationManifest(store, target))
  )
  return {
    targetId,
    targetLabel: target.label,
    claimable: !blockers.some(isBlockingLoftdMigrationBlocker),
    blockers
  }
}

/** Confirmed Move anyway can leave saved state, but desktop drafts that cannot be left still block. */
export function leaveBehindClearsLoftdMigrationBlockers(
  store: LoftdMigrationPreflightStore & Pick<Store, 'createLoftdMigrationLeaveBehindView'>,
  targetId: string,
  bridgedPtyIds: readonly string[] = [],
  isBridgedPaneLease?: LoftdMigrationPaneLeasePredicate
): boolean {
  const view = store.createLoftdMigrationLeaveBehindView(targetId)
  const preflight = preflightLoftdMigrationExport(
    {
      ...view,
      getSshTarget: (id) => store.getSshTarget(id),
      getSshRemotePtyLeases: (id) => store.getSshRemotePtyLeases(id)
    },
    targetId,
    undefined,
    bridgedPtyIds
  )
  const target = store.getSshTarget(targetId)
  return (
    preflight.claimable &&
    target !== undefined &&
    preservesLoftdMigrationBridgedPanes(
      createLoftdMigrationManifest(view, target).payload,
      store.getSshRemotePtyLeases(targetId),
      bridgedPtyIds,
      isBridgedPaneLease
    )
  )
}

/** Only saved state blocks: a confirmed "Move anyway" may leave it on this desktop. */
export function onlyLeavableLoftdMigrationBlockers(
  blockers: readonly LoftdMigrationBlocker[]
): boolean {
  const blocking = blockers.filter(isBlockingLoftdMigrationBlocker)
  return (
    blocking.length > 0 &&
    blocking.every((blocker) => blocker.code === 'loftd_migration_dependent_state')
  )
}

export function isBlockingLoftdMigrationBlocker(blocker: LoftdMigrationBlocker): boolean {
  return (
    blocker.category !== 'drainable-static-state' &&
    blocker.code !== 'loftd_migration_saved_port_forwards'
  )
}
