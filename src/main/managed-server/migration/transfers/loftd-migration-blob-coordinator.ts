/** Check every blob kind against destination capabilities before uploading. Resume from staged offsets and confirm lost acknowledgements by re-reading state; never assume delivery or silently omit unsupported data. */
import {
  LOFTD_MIGRATION_BLOB_CHUNK_BYTES,
  type LoftdMigrationBlobChunkRequest,
  type LoftdMigrationBlobChunkResult,
  type LoftdMigrationBlobDescriptor,
  assertLoftdMigrationBlobSet,
  findUnsupportedMigrationBlobKind,
  loftdMigrationBlobIdentity,
  loftdMigrationBlobKindUnsupportedBlocker,
  sameLoftdMigrationBlob
} from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import type {
  LoftdMigrationCatalogState,
  LoftdMigrationManifest
} from '../../../../shared/loftd-migration/loftd-migration-manifest'

export type LoftdMigrationBlobSource = {
  /** Return the descriptor's exact hashed bytes at offset, up to maxBytes. */
  readChunk: (
    descriptor: LoftdMigrationBlobDescriptor,
    offset: number,
    maxBytes: number
  ) => Promise<Buffer>
}

export type LoftdMigrationBlobDestination = {
  readCapabilities: () => Promise<readonly string[]>
  readState: (manifest: LoftdMigrationManifest) => Promise<LoftdMigrationCatalogState>
  stageChunk: (request: LoftdMigrationBlobChunkRequest) => Promise<LoftdMigrationBlobChunkResult>
}

/** Serve exported bytes, refusing any descriptor they were not exported as. */
export function exportedLoftdMigrationBlobSource(
  blobs: readonly { descriptor: LoftdMigrationBlobDescriptor; bytes: Buffer }[]
): LoftdMigrationBlobSource {
  return {
    readChunk: async (descriptor, offset, maxBytes) => {
      const blob = blobs.find((entry) => sameLoftdMigrationBlob(entry.descriptor, descriptor))
      if (!blob) {
        throw new Error(`orcad_migration_source_blob_changed:${descriptor.blobKind}`)
      }
      return blob.bytes.subarray(offset, offset + maxBytes)
    }
  }
}

type LoftdMigrationBlobTransfer = {
  source: LoftdMigrationBlobSource
  manifest: LoftdMigrationManifest
  blobs: readonly LoftdMigrationBlobDescriptor[]
  destination: LoftdMigrationBlobDestination
}

type StagedCatalogState = Extract<LoftdMigrationCatalogState, { state: 'staged' }>

export async function transferLoftdMigrationBlobs(
  transfer: LoftdMigrationBlobTransfer
): Promise<void> {
  if (transfer.blobs.length === 0) {
    return
  }
  assertLoftdMigrationBlobSet(transfer.blobs)
  const unsupported = findUnsupportedMigrationBlobKind(
    transfer.blobs,
    await transfer.destination.readCapabilities()
  )
  if (unsupported) {
    throw new Error(loftdMigrationBlobKindUnsupportedBlocker(unsupported))
  }
  const offsets = receivedOffsets(transfer, await readStagedState(transfer))
  for (const blob of transfer.blobs) {
    let offset = offsets.get(loftdMigrationBlobIdentity(blob)) ?? 0
    while (offset < blob.byteLength) {
      const bytes = await transfer.source.readChunk(
        blob,
        offset,
        Math.min(LOFTD_MIGRATION_BLOB_CHUNK_BYTES, blob.byteLength - offset)
      )
      if (
        bytes.length === 0 ||
        bytes.length > LOFTD_MIGRATION_BLOB_CHUNK_BYTES ||
        offset + bytes.length > blob.byteLength
      ) {
        throw new Error(`orcad_migration_source_blob_changed:${blob.blobKind}`)
      }
      const request: LoftdMigrationBlobChunkRequest = {
        migrationId: transfer.manifest.migrationId,
        manifestSha256: transfer.manifest.manifestSha256,
        blob: { ...blob },
        offset,
        bytesBase64: bytes.toString('base64')
      }
      offset = await stageChunkWithRecovery(transfer, request, offset + bytes.length)
    }
  }
  assertAllReceived(transfer, await readStagedState(transfer))
}

async function readStagedState(transfer: LoftdMigrationBlobTransfer): Promise<StagedCatalogState> {
  const state = await transfer.destination.readState(transfer.manifest)
  if (state.state !== 'staged') {
    throw new Error('orcad_migration_blob_catalog_not_staged')
  }
  return state
}

function receivedOffsets(
  transfer: LoftdMigrationBlobTransfer,
  state: StagedCatalogState
): Map<string, number> {
  const wanted = new Map(transfer.blobs.map((blob) => [loftdMigrationBlobIdentity(blob), blob]))
  const offsets = new Map<string, number>()
  for (const upload of state.blobUploads ?? []) {
    const blob = wanted.get(loftdMigrationBlobIdentity(upload))
    // A reused key with different bytes is another capture; restaging would mix them.
    if (!blob || !sameLoftdMigrationBlob(blob, upload)) {
      throw new Error(`orcad_migration_blob_descriptor_conflict:${upload.blobKind}`)
    }
    offsets.set(loftdMigrationBlobIdentity(upload), upload.receivedBytes)
  }
  return offsets
}

function assertAllReceived(transfer: LoftdMigrationBlobTransfer, state: StagedCatalogState): void {
  const received = receivedOffsets(transfer, state)
  for (const blob of transfer.blobs) {
    if (received.get(loftdMigrationBlobIdentity(blob)) !== blob.byteLength) {
      throw new Error(`orcad_migration_blob_transfer_incomplete:${blob.blobKind}`)
    }
  }
}

async function stageChunkWithRecovery(
  transfer: LoftdMigrationBlobTransfer,
  request: LoftdMigrationBlobChunkRequest,
  expectedOffset: number
): Promise<number> {
  try {
    const result = await transfer.destination.stageChunk(request)
    if (result.receivedBytes !== expectedOffset) {
      throw new Error('orcad_migration_blob_ack_invalid')
    }
    return result.receivedBytes
  } catch (error) {
    try {
      const observed = await transfer.destination.readState(transfer.manifest)
      const received =
        observed.state === 'staged'
          ? observed.blobUploads?.find(
              (entry) =>
                loftdMigrationBlobIdentity(entry) === loftdMigrationBlobIdentity(request.blob)
            )?.receivedBytes
          : undefined
      if (received === expectedOffset) {
        return received
      }
    } catch {
      // Unverifiable chunks retain the original failure.
    }
    throw error
  }
}
