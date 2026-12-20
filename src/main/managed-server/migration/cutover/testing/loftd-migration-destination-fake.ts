import { vi, type Mock } from 'vitest'
import type {
  LoftdMigrationCatalogState,
  LoftdMigrationManifest
} from '../../../../../shared/loftd-migration/loftd-migration-manifest'
import { parseLoftdMigrationManifest } from '../../../../../shared/loftd-migration/loftd-migration-manifest-validation'
import { advertisedLoftdMigrationDestinationCapabilities } from '../../../../loftd/migration/loftd-migration-destination-capabilities'
import { assertLoftdMigrationManifestDigest } from '../../../../loftd/migration/loftd-migration-manifest-digest'
import type { Store } from '../../../../persistence/loading-store/store'
import type { LoftdMigrationDestinationCatalog } from '../loftd-migration-cutover-coordinator'

type Catalog = LoftdMigrationDestinationCatalog

export type FakeLoftdMigrationDestination = { commits: number } & {
  [Method in keyof Catalog]: Mock<Catalog[Method]>
}

/** Model idempotent stage and receipt-keyed commit with separate catalog state for each migration, including later deltas. */
export function fakeLoftdMigrationDestination(): FakeLoftdMigrationDestination {
  const states = new Map<string, 'absent' | 'staged' | 'committed'>()
  const stateOf = (manifest: Pick<LoftdMigrationManifest, 'migrationId'>) =>
    states.get(manifest.migrationId) ?? 'absent'
  const view = (manifest: LoftdMigrationManifest): LoftdMigrationCatalogState => {
    const state = stateOf(manifest)
    const base = { migrationId: manifest.migrationId, manifestSha256: manifest.manifestSha256 }
    if (state === 'committed') {
      return {
        ...base,
        state,
        receipt: {
          version: 1,
          migrationId: manifest.migrationId,
          manifestSha256: manifest.manifestSha256,
          source: manifest.source,
          importedAt: '2026-10-01T00:00:00.000Z',
          repositoryIds: [],
          projectGroupIds: [],
          folderWorkspaceIds: []
        }
      }
    }
    return state === 'staged'
      ? { ...base, state, stagedAt: '2026-10-01T00:00:00.000Z', snapshotUploads: [] }
      : { ...base, state }
  }
  const destination: FakeLoftdMigrationDestination = {
    commits: 0,
    readState: vi.fn<Catalog['readState']>(async (manifest: LoftdMigrationManifest) =>
      view(manifest)
    ),
    stage: vi.fn<Catalog['stage']>(async (manifest: LoftdMigrationManifest) => {
      if (stateOf(manifest) === 'absent') {
        states.set(manifest.migrationId, 'staged')
      }
      return view(manifest)
    }),
    commit: vi.fn<Catalog['commit']>(async (manifest: LoftdMigrationManifest) => {
      if (stateOf(manifest) === 'staged') {
        states.set(manifest.migrationId, 'committed')
        destination.commits += 1
      }
      return view(manifest)
    }),
    abort: vi.fn<Catalog['abort']>(async (manifest: LoftdMigrationManifest) => {
      const aborted = stateOf(manifest) === 'staged'
      if (aborted) {
        states.set(manifest.migrationId, 'absent')
      }
      return { ...view(manifest), aborted, ...(aborted ? {} : { durableAbsent: true as const }) }
    }),
    abortByReference: vi.fn<Catalog['abortByReference']>(async (manifest) => {
      const identity = {
        migrationId: manifest.migrationId,
        manifestSha256: manifest.manifestSha256
      }
      if (stateOf(manifest) === 'committed') {
        return { ...identity, state: 'committed', aborted: false }
      }
      const aborted = stateOf(manifest) === 'staged'
      states.delete(manifest.migrationId)
      return { ...identity, state: 'absent', aborted, durableAbsent: true }
    }),
    stageChunk: vi.fn<Catalog['stageChunk']>(),
    readCapabilities: vi.fn<Catalog['readCapabilities']>(async () => []),
    stageBlobChunk: vi.fn<Catalog['stageBlobChunk']>()
  }
  return destination
}

/** A host server's real import, behind manifests sent as the RPC handler receives them. */
export function storeBackedLoftdMigrationDestination(server: Store): Catalog {
  const sent = (manifest: LoftdMigrationManifest): LoftdMigrationManifest => {
    const raw = JSON.parse(JSON.stringify(manifest))
    assertLoftdMigrationManifestDigest(raw)
    return parseLoftdMigrationManifest(raw)
  }
  return {
    readState: async (manifest) => server.getLoftdMigrationCatalogState(sent(manifest)),
    stage: async (manifest) => server.stageLoftdMigrationCatalog(sent(manifest)),
    commit: async (manifest) => server.commitStagedLoftdMigrationCatalog(sent(manifest)),
    abort: async (manifest) => {
      const result = server.abortStagedLoftdMigrationCatalog(sent(manifest))
      return result.aborted ? result : { ...result, durableAbsent: true as const }
    },
    abortByReference: async (reference) =>
      server.abortStagedLoftdMigrationCatalogByReference(reference),
    stageChunk: async (request) => server.stageLoftdMigrationSnapshotChunk(request),
    readCapabilities: async () => advertisedLoftdMigrationDestinationCapabilities(),
    stageBlobChunk: async (request) => server.stageLoftdMigrationBlobChunk(request)
  }
}
