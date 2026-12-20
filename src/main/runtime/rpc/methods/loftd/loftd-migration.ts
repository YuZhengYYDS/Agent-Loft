import type { z } from 'zod'
import {
  LoftdMigrationCatalogParams,
  LoftdMigrationCatalogReferenceParams,
  LoftdMigrationCommitCatalogParams
} from '../../../../../shared/rpc-contract/host-management/loftd-migration-params'
import { parseLoftdMigrationManifest } from '../../../../../shared/loftd-migration/loftd-migration-manifest-validation'
import { LoftdMigrationSnapshotChunkRequestSchema } from '../../../../../shared/loftd-migration/loftd-migration-scrollback'
import { LoftdMigrationBlobChunkRequestSchema } from '../../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import { assertLoftdMigrationManifestDigest } from '../../../../loftd/migration/loftd-migration-manifest-digest'
import { assertLoftdMigrationSourceServedHere } from '../../../../loftd/migration/loftd-migration-wsl-destination'
import { defineMethod, type RpcContext } from '../../core'

export const LOFTD_MIGRATION_METHODS = [
  defineMethod({
    name: 'orcad.migration.stageCatalog',
    permission: 'host-admin',
    share: 'not-shared',
    params: LoftdMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageLoftdMigrationCatalog(migrationManifest(params), {
        signal: context.signal
      })
    }
  }),
  defineMethod({
    name: 'orcad.migration.commitCatalog',
    permission: 'host-admin',
    share: 'not-shared',
    params: LoftdMigrationCommitCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.commitStagedLoftdMigrationCatalog(migrationManifest(params), {
        signal: context.signal,
        ...(params.expectedBlobs ? { expectedBlobs: params.expectedBlobs } : {})
      })
    }
  }),
  defineMethod({
    name: 'orcad.migration.stageSnapshotChunk',
    permission: 'host-admin',
    share: 'not-shared',
    params: LoftdMigrationSnapshotChunkRequestSchema,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageLoftdMigrationSnapshotChunk(params)
    }
  }),
  // A separate method, not a field on stageSnapshotChunk: an older host would strip the field and
  // stage the bytes as a snapshot.
  defineMethod({
    name: 'orcad.migration.stageBlobChunk',
    permission: 'host-admin',
    share: 'not-shared',
    params: LoftdMigrationBlobChunkRequestSchema,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageLoftdMigrationBlobChunk(params)
    }
  }),
  defineMethod({
    name: 'orcad.migration.abortCatalog',
    permission: 'host-admin',
    share: 'not-shared',
    params: LoftdMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.abortStagedLoftdMigrationCatalog(migrationManifest(params), {
        signal: context.signal
      })
    }
  }),
  // Why a reference: a source fenced on a manifest no request can carry must still be releasable.
  defineMethod({
    name: 'orcad.migration.abortCatalogByReference',
    permission: 'host-admin',
    share: 'not-shared',
    params: LoftdMigrationCatalogReferenceParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.abortStagedLoftdMigrationCatalogByReference(params, {
        signal: context.signal
      })
    }
  }),
  defineMethod({
    name: 'orcad.migration.catalogState',
    permission: 'host-admin',
    share: 'not-shared',
    params: LoftdMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.getLoftdMigrationCatalogState(migrationManifest(params))
    }
  })
]

function migrationManifest(params: z.infer<typeof LoftdMigrationCatalogParams>) {
  const manifest = parseLoftdMigrationManifest(params.manifest)
  // Raw, not parsed: parsing drops fields this host predates, which a newer client signed.
  assertLoftdMigrationManifestDigest(params.manifest)
  assertLoftdMigrationSourceServedHere(manifest.source)
  return manifest
}

function requireMigrationRuntimeClient(context: RpcContext): void {
  if (context.clientKind !== 'runtime' || !context.pairedDeviceId) {
    throw new Error('orcad_migration_runtime_client_required')
  }
}
