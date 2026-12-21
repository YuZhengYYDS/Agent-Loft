/** Subtract earlier migrations' currently retained rows/state; export only additions. Never merge overlapping old source copies over server-owned state. */
import type {
  LoftdDeltaMovePreview,
  LoftdDeltaMoveRow
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import type {
  LoftdMigrationCatalogPayload,
  LoftdMigrationManifest
} from '../../../../shared/loftd-migration/loftd-migration-manifest'
import {
  isRetainedLoftdMigrationSourceCutover,
  type LoftdMigrationSourceCutover
} from '../../../../shared/loftd-migration/loftd-migration-source-cutover'

import type { SshTarget } from '../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../persistence/loading-store/store'
import { collectLoftdMigrationSourceCatalog } from '../../../persistence/migrating-loftd-catalog/source/catalog/loftd-source-catalog'
import { listLoftdMigrationCutoverChainForTarget } from '../../../persistence/migrating-loftd-catalog/cutover-journals/loftd-migration-cutover-journal'
import {
  createLoftdMigrationManifest,
  loftdMigrationCatalogIds,
  type LoftdMigrationCatalogIds
} from '../../../persistence/migrating-loftd-catalog/source/catalog/loftd-migration-manifest-export'
import type { LoftdMigrationSnapshotSource } from '../transfers/loftd-migration-snapshot-coordinator'
import { collectUntransferredDependentBlockers } from '../../../ssh/targets/ssh-target-loftd-dependents'
import type { LoftdMigrationPreflightStore } from '../../../ssh/targets/ssh-target-loftd-preflight'

export type LoftdDeltaSourceStore = LoftdMigrationPreflightStore & LoftdMigrationSnapshotSource

export function unfinishedLoftdDelta(
  chain: readonly LoftdMigrationSourceCutover[]
): LoftdMigrationSourceCutover | null {
  const head = chain.at(-1)
  return head?.supersedesMigrationId &&
    head.phase !== 'source-retired' &&
    !isRetainedLoftdMigrationSourceCutover(head)
    ? head
    : null
}

export function committedLoftdMigrationChain(
  chain: readonly LoftdMigrationSourceCutover[]
): LoftdMigrationSourceCutover[] {
  return (unfinishedLoftdDelta(chain) ? chain.slice(0, -1) : chain).filter(
    (cutover) => cutover.phase === 'destination-committed' || cutover.phase === 'source-retired'
  )
}

export function loftdDeltaSourceStore(
  store: Store,
  target: SshTarget,
  moved: readonly LoftdMigrationSourceCutover[],
  /** Older interrupted deltas may still include server-owned groups. */
  journaled?: LoftdMigrationManifest
): LoftdDeltaSourceStore {
  const ids = loftdMigrationCatalogIds(moved.map((cutover) => cutover.manifest.payload))
  // Never move projects/groups already owned through earlier links.
  const linked = moved.flatMap((cutover) => cutover.linkedRepositoryIds ?? [])
  const linkedGroups = moved.flatMap((cutover) => cutover.linkedProjectGroupIds ?? [])
  const linkedFolders = moved.flatMap((cutover) => cutover.linkedFolderWorkspaceIds ?? [])
  // New rows reference server-owned groups; exporting retained copies could overwrite newer server edits.
  const serverGroups = new Set([...ids.projectGroupIds, ...linkedGroups])
  const exported = new Set(journaled?.payload.projectGroups.map((group) => group.id))
  return loftdSourceStoreWithout(
    store,
    target,
    {
      ...ids,
      repositoryIds: new Set([...ids.repositoryIds, ...linked]),
      folderWorkspaceIds: new Set([...ids.folderWorkspaceIds, ...linkedFolders]),
      projectGroupIds: serverGroups
    },
    moved.at(-1)?.destinationEnvironmentId,
    new Set([...serverGroups].filter((id) => !exported.has(id)))
  )
}

export function loftdSourceStoreWithout(
  store: Store,
  target: SshTarget,
  owned: LoftdMigrationCatalogIds,
  destinationEnvironmentId: string | undefined,
  /** Groups the server's record wins for: never exported, even while a moving row sits in one. */
  serverGroupIds: ReadonlySet<string> = new Set()
): LoftdDeltaSourceStore {
  const ownedNow = createLoftdMigrationManifest(store, target, {
    destinationEnvironmentId,
    onlyCatalog: owned
  })
  const view = store.createLoftdMigrationDeltaView(ownedNow)
  return {
    ...view,
    serverOwnedProjectGroupIds: serverGroupIds,
    getSshTarget: (id) => store.getSshTarget(id),
    getSshRemotePtyLeases: (id) => store.getSshRemotePtyLeases(id),
    readLoftdMigrationSourceSnapshotChunk: (...args) =>
      store.readLoftdMigrationSourceSnapshotChunk(...args)
  }
}

export type LoftdDeltaMovePlan = LoftdDeltaMovePreview & {
  manifest: LoftdMigrationManifest
  moved: LoftdMigrationSourceCutover[]
  head: LoftdMigrationSourceCutover
  resumes: LoftdMigrationSourceCutover | null
  source: LoftdDeltaSourceStore
}

export function planLoftdDeltaMove(
  userDataPath: string,
  store: Store,
  target: SshTarget,
  options: { migrationId?: string; now?: () => Date } = {}
): LoftdDeltaMovePlan {
  const environmentId = target.loftdFence?.environmentId
  if (!environmentId || !target.loftdFence?.sourceChangedAt) {
    throw new Error('loftd_delta_not_changed')
  }
  const chain = listLoftdMigrationCutoverChainForTarget(userDataPath, target.id)
  const resumes = unfinishedLoftdDelta(chain)
  const moved = committedLoftdMigrationChain(chain)
  const head = chain.at(resumes ? -2 : -1)
  if (
    !head ||
    !isRetainedLoftdMigrationSourceCutover(head) ||
    moved.at(-1)?.migrationId !== head.migrationId
  ) {
    throw new Error('loftd_delta_no_retained_migration')
  }
  const source = loftdDeltaSourceStore(store, target, moved, resumes?.manifest)
  const manifest =
    resumes?.manifest ??
    createLoftdMigrationManifest(source, target, {
      migrationId: options.migrationId,
      now: options.now,
      destinationEnvironmentId: environmentId
    })
  const current = collectLoftdMigrationSourceCatalog(store, target)
  return {
    sshTargetId: target.id,
    environmentId,
    added: catalogRows(manifest.payload),
    notReflected: notReflected(
      current,
      moved.map((cutover) => cutover.manifest.payload)
    ),
    blockers: collectUntransferredDependentBlockers(source, manifest),
    manifest,
    moved,
    head,
    resumes,
    source
  }
}

function catalogRows(catalog: LoftdMigrationCatalogPayload): LoftdDeltaMoveRow[] {
  return [
    ...catalog.repositories.map((row) => ({
      kind: 'repository' as const,
      id: row.id,
      label: row.displayName
    })),
    ...catalog.folderWorkspaces.map((row) => ({
      kind: 'folder-workspace' as const,
      id: row.id,
      label: row.name
    })),
    ...catalog.projectGroups.map((row) => ({
      kind: 'project-group' as const,
      id: row.id,
      label: row.name
    }))
  ]
}

/** Rows earlier migrations moved that an older build has since changed or removed. */
function notReflected(
  current: LoftdMigrationCatalogPayload,
  movedPayloads: readonly LoftdMigrationCatalogPayload[]
): LoftdDeltaMovePreview['notReflected'] {
  const latestMoved = new Map<string, { row: LoftdDeltaMoveRow; identity: string }>()
  for (const payload of movedPayloads) {
    for (const row of catalogRows(payload)) {
      latestMoved.set(`${row.kind}:${row.id}`, { row, identity: identityOf(payload, row) })
    }
  }
  const currentByKey = new Map(
    catalogRows(current).map((row) => [`${row.kind}:${row.id}`, identityOf(current, row)])
  )
  const edited: LoftdDeltaMoveRow[] = []
  const removed: LoftdDeltaMoveRow[] = []
  for (const [key, moved] of latestMoved) {
    const identity = currentByKey.get(key)
    if (identity === undefined) {
      removed.push(moved.row)
    } else if (identity !== moved.identity) {
      edited.push(moved.row)
    }
  }
  return { edited, removed }
}

function identityOf(catalog: LoftdMigrationCatalogPayload, row: LoftdDeltaMoveRow): string {
  switch (row.kind) {
    case 'repository': {
      const repo = catalog.repositories.find((entry) => entry.id === row.id)
      return `${repo?.path}\0${repo?.displayName}`
    }
    case 'folder-workspace': {
      const folder = catalog.folderWorkspaces.find((entry) => entry.id === row.id)
      return `${folder?.folderPath}\0${folder?.name}`
    }
    case 'project-group':
      return catalog.projectGroups.find((entry) => entry.id === row.id)?.name ?? ''
  }
}
