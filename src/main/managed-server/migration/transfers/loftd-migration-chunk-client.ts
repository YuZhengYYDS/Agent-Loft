import { parseLoftdMigrationSnapshotChunkResult } from '../../../../shared/loftd-migration/loftd-migration-scrollback'
import type {
  LoftdMigrationSnapshotChunkRequest,
  LoftdMigrationSnapshotChunkResult
} from '../../../../shared/loftd-migration/loftd-migration-scrollback'

import {
  findUnsupportedMigrationBlobKind,
  loftdMigrationBlobKindUnsupportedBlocker,
  parseLoftdMigrationBlobChunkResult
} from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'

import type {
  LoftdMigrationBlobChunkRequest,
  LoftdMigrationBlobChunkResult
} from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'

import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import type { CatalogRequestOptions } from '../catalog/loftd-migration-request'
import { sendSupportedMigrationRequest } from '../catalog/loftd-migration-request'

export async function stageRemoteLoftdMigrationSnapshotChunk(
  pairingCode: string,
  request: LoftdMigrationSnapshotChunkRequest,
  options: CatalogRequestOptions = {}
): Promise<LoftdMigrationSnapshotChunkResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('orcad_migration_pairing_code_invalid')
  }
  const response = await sendSupportedMigrationRequest(
    pairing,
    'orcad.migration.stageSnapshotChunk',
    request,
    options
  )
  if (!response.ok) {
    throw new Error(`orcad_migration_snapshot_failed:${response.error.message}`)
  }
  return parseLoftdMigrationSnapshotChunkResult(response.result, request)
}

export async function stageRemoteLoftdMigrationBlobChunk(
  pairingCode: string,
  request: LoftdMigrationBlobChunkRequest,
  options: CatalogRequestOptions = {}
): Promise<LoftdMigrationBlobChunkResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('orcad_migration_pairing_code_invalid')
  }
  const response = await sendSupportedMigrationRequest(
    pairing,
    'orcad.migration.stageBlobChunk',
    request,
    options,
    false,
    null,
    // Recheck every request so a downgraded destination cannot stage an unsupported blob kind.
    (capabilities) => {
      const unsupported = findUnsupportedMigrationBlobKind([request.blob], capabilities)
      if (unsupported) {
        throw new Error(loftdMigrationBlobKindUnsupportedBlocker(unsupported))
      }
    }
  )
  if (!response.ok) {
    throw new Error(`orcad_migration_blob_failed:${response.error.message}`)
  }
  return parseLoftdMigrationBlobChunkResult(response.result, request)
}
