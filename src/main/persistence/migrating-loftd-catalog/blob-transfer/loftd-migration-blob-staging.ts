// The manifest omits blobs; descriptor filenames make staged uploads resumable after restart.
import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  LOFTD_MIGRATION_BLOB_KINDS,
  assertLoftdMigrationBlobSet,
  decodeLoftdMigrationBlobChunk,
  loftdMigrationBlobIdentity,
  parseLoftdMigrationBlobDescriptor,
  sameLoftdMigrationBlob,
  type LoftdMigrationBlobChunkRequest,
  type LoftdMigrationBlobChunkResult,
  type LoftdMigrationBlobDescriptor,
  type LoftdMigrationBlobKind,
  type LoftdMigrationBlobUploadState
} from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import type { LoftdMigrationManifest } from '../../../../shared/loftd-migration/loftd-migration-manifest'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  appendLoftdMigrationStagedChunk,
  ensureLoftdMigrationDirectory,
  inspectLoftdMigrationFinalFile,
  linkLoftdMigrationStagedFile,
  loftdMigrationFileMatches,
  loftdMigrationStagedFileSize,
  loftdMigrationStagingDirectory,
  loftdMigrationStagingKey,
  pruneLoftdMigrationKeyedDirectories,
  pruneLoftdMigrationStagingDirectories,
  removeLoftdMigrationStagingDirectory,
  requireStagedLoftdMigrationManifest,
  type LoftdMigrationRequestIdentity
} from './loftd-migration-staged-file'

const RECEIVED_DIRECTORY = 'received'
const STAGED_BLOB_NAME = /^([^.]+)\.([a-f0-9]{64})\.([1-9][0-9]*)\.part$/

type LoftdMigrationBlobName = Pick<LoftdMigrationBlobDescriptor, 'blobKind' | 'key'>

type ReceivedBlobPathResolver = (
  root: string,
  manifest: LoftdMigrationRequestIdentity,
  descriptor: LoftdMigrationBlobName
) => string

const receivedDirectoryPath: ReceivedBlobPathResolver = (root, manifest, descriptor) =>
  join(receivedBlobsDirectory(root, manifest), descriptor.blobKind, descriptor.key)

const RECEIVED_BLOB_DESTINATIONS: Record<LoftdMigrationBlobKind, ReceivedBlobPathResolver> = {
  'terminal-restore-hints': receivedDirectoryPath,
  'shell-history': receivedDirectoryPath,
  'agent-session-records': receivedDirectoryPath,
  'terminal-history': receivedDirectoryPath,
  'automation-run-history': receivedDirectoryPath
}

export function getLoftdMigrationReceivedBlobPath(
  root: string,
  manifest: LoftdMigrationRequestIdentity,
  descriptor: LoftdMigrationBlobName
): string {
  return RECEIVED_BLOB_DESTINATIONS[descriptor.blobKind](root, manifest, descriptor)
}

export function listLoftdMigrationReceivedBlobNames(
  root: string,
  manifest: LoftdMigrationRequestIdentity,
  blobKind: LoftdMigrationBlobKind
): string[] {
  return readDirectory(join(receivedBlobsDirectory(root, manifest), blobKind))
}

export type LoftdMigrationBlobChunkStaging = {
  stagedManifest: LoftdMigrationManifest | null
  root: string
  request: LoftdMigrationBlobChunkRequest
}

export function stageLoftdMigrationBlobChunk(
  args: LoftdMigrationBlobChunkStaging
): LoftdMigrationBlobChunkResult {
  const manifest = requireStagedLoftdMigrationManifest(
    args.stagedManifest,
    args.request,
    'loftd_migration_blob_catalog_not_staged'
  )
  const descriptor = parseLoftdMigrationBlobDescriptor(args.request.blob)
  const bytes = decodeLoftdMigrationBlobChunk(args.request.bytesBase64)
  const staged = stagedBlobDescriptors(args.root, manifest)
  const existing = staged.find(
    (entry) => loftdMigrationBlobIdentity(entry) === loftdMigrationBlobIdentity(descriptor)
  )
  if (existing && !sameLoftdMigrationBlob(existing, descriptor)) {
    // Replacing staged bytes requires abort and restage.
    throw new Error(`loftd_migration_blob_descriptor_conflict:${descriptor.blobKind}`)
  }
  if (!existing) {
    assertLoftdMigrationBlobSet([...staged, descriptor])
  }
  const path = stagedBlobPath(args.root, manifest, descriptor)
  ensureLoftdMigrationDirectory(dirname(path))
  const receivedBytes = appendLoftdMigrationStagedChunk({
    channel: 'blob',
    path,
    offset: args.request.offset,
    bytes,
    byteLength: descriptor.byteLength
  })
  return {
    migrationId: args.request.migrationId,
    manifestSha256: args.request.manifestSha256,
    blobKind: descriptor.blobKind,
    key: descriptor.key,
    receivedBytes
  }
}

export function inspectLoftdMigrationBlobUploads(
  manifest: LoftdMigrationManifest,
  root: string
): LoftdMigrationBlobUploadState[] | undefined {
  const uploads = stagedBlobDescriptors(root, manifest).map((descriptor) => ({
    ...descriptor,
    receivedBytes:
      inspectReceivedBlob(root, manifest, descriptor) === 'matching'
        ? descriptor.byteLength
        : loftdMigrationStagedFileSize(
            stagedBlobPath(root, manifest, descriptor),
            descriptor.byteLength
          )
  }))
  return uploads.length > 0 ? uploads : undefined
}

export function assertLoftdMigrationBlobsReady(
  manifest: LoftdMigrationManifest,
  root: string
): void {
  for (const upload of inspectLoftdMigrationBlobUploads(manifest, root) ?? []) {
    const label = `${upload.blobKind}:${upload.key}`
    const finalStatus = inspectReceivedBlob(root, manifest, upload)
    if (finalStatus === 'conflict') {
      throw new Error(`loftd_migration_blob_destination_conflict:${label}`)
    }
    if (upload.receivedBytes !== upload.byteLength) {
      throw new Error(`loftd_migration_blob_incomplete:${label}`)
    }
    if (
      finalStatus !== 'matching' &&
      !loftdMigrationFileMatches(stagedBlobPath(root, manifest, upload), upload)
    ) {
      throw new Error(`loftd_migration_blob_digest_mismatch:${label}`)
    }
  }
}

/** Verified staged files; call after assertLoftdMigrationBlobsReady in the same synchronous turn. */
export function stagedLoftdMigrationBlobFiles(
  manifest: LoftdMigrationManifest,
  root: string
): { descriptor: LoftdMigrationBlobDescriptor; path: string }[] {
  return stagedBlobDescriptors(root, manifest).map((descriptor) => ({
    descriptor,
    path: stagedBlobPath(root, manifest, descriptor)
  }))
}

/** A blob's verified bytes, staged or already moved to received by an earlier commit attempt. */
export function readLoftdMigrationBlob(
  manifest: LoftdMigrationManifest,
  root: string,
  descriptor: LoftdMigrationBlobDescriptor
): Buffer {
  for (const path of [
    stagedBlobPath(root, manifest, descriptor),
    getLoftdMigrationReceivedBlobPath(root, manifest, descriptor)
  ]) {
    if (loftdMigrationFileMatches(path, descriptor)) {
      return readFileSync(path)
    }
  }
  throw new Error(`loftd_migration_blob_incomplete:${descriptor.blobKind}:${descriptor.key}`)
}

/** Reject missing or extra blobs, including leftovers from another capture. */
export function assertLoftdMigrationBlobSetMatches(
  manifest: LoftdMigrationManifest,
  root: string,
  expected: readonly LoftdMigrationBlobDescriptor[]
): void {
  assertLoftdMigrationBlobSet(expected)
  const wanted = new Map(expected.map((entry) => [loftdMigrationBlobIdentity(entry), entry]))
  const staged = stagedBlobDescriptors(root, manifest)
  const stagedIds = new Set(staged.map(loftdMigrationBlobIdentity))
  for (const descriptor of staged) {
    const match = wanted.get(loftdMigrationBlobIdentity(descriptor))
    if (!match || !sameLoftdMigrationBlob(match, descriptor)) {
      throw blobSetMismatch(descriptor)
    }
  }
  for (const identity of receivedBlobIdentities(root, manifest)) {
    if (!wanted.has(identity)) {
      throw new Error('loftd_migration_blob_set_mismatch')
    }
  }
  for (const descriptor of expected) {
    // Previous commit attempts may have moved these bytes to received.
    if (
      !stagedIds.has(loftdMigrationBlobIdentity(descriptor)) &&
      inspectReceivedBlob(root, manifest, descriptor) !== 'matching'
    ) {
      throw blobSetMismatch(descriptor)
    }
  }
}

/** Call assertLoftdMigrationBlobsReady in the same synchronous turn so no chunk can change verified bytes. */
export function commitLoftdMigrationBlobs(manifest: LoftdMigrationManifest, root: string): void {
  const directories = new Set<string>()
  for (const descriptor of stagedBlobDescriptors(root, manifest)) {
    const finalPath = getLoftdMigrationReceivedBlobPath(root, manifest, descriptor)
    ensureLoftdMigrationDirectory(dirname(finalPath))
    linkLoftdMigrationStagedFile({
      stagedPath: stagedBlobPath(root, manifest, descriptor),
      finalPath,
      expected: descriptor,
      conflictError: `loftd_migration_blob_destination_conflict:${descriptor.blobKind}:${descriptor.key}`
    })
    directories.add(dirname(finalPath))
  }
  for (const directory of directories) {
    syncDirectoryDurablySync(directory)
  }
  removeLoftdMigrationStagingDirectory(root, manifest)
}

/** Also remove blobs moved by a commit that never landed. */
export function abortLoftdMigrationBlobs(manifest: LoftdMigrationManifest, root: string): void {
  removeLoftdMigrationStagingDirectory(root, manifest)
  rmSync(receivedBlobsDirectory(root, manifest), { recursive: true, force: true })
}

export function pruneLoftdMigrationBlobStaging(
  stagedManifests: readonly LoftdMigrationManifest[],
  committedMigrations: readonly LoftdMigrationRequestIdentity[],
  root: string
): void {
  pruneLoftdMigrationStagingDirectories(root, stagedManifests)
  pruneLoftdMigrationKeyedDirectories(join(root, RECEIVED_DIRECTORY), [
    ...stagedManifests,
    ...committedMigrations
  ])
}

function blobSetMismatch(descriptor: LoftdMigrationBlobDescriptor): Error {
  return new Error(`loftd_migration_blob_set_mismatch:${descriptor.blobKind}:${descriptor.key}`)
}

function receivedBlobIdentities(root: string, manifest: LoftdMigrationManifest): string[] {
  const received = receivedBlobsDirectory(root, manifest)
  return LOFTD_MIGRATION_BLOB_KINDS.flatMap((blobKind) =>
    readDirectory(join(received, blobKind)).map((key) =>
      loftdMigrationBlobIdentity({ blobKind, key })
    )
  )
}

function stagedBlobDescriptors(
  root: string,
  manifest: LoftdMigrationManifest
): LoftdMigrationBlobDescriptor[] {
  const staging = loftdMigrationStagingDirectory(root, manifest)
  const descriptors: LoftdMigrationBlobDescriptor[] = []
  for (const blobKind of LOFTD_MIGRATION_BLOB_KINDS) {
    for (const name of readDirectory(join(staging, blobKind))) {
      const match = STAGED_BLOB_NAME.exec(name)
      if (!match) {
        continue
      }
      try {
        descriptors.push(
          parseLoftdMigrationBlobDescriptor({
            blobKind,
            key: match[1],
            sha256: match[2],
            byteLength: Number(match[3])
          })
        )
      } catch {
        // Foreign names cannot belong to the staged set.
      }
    }
  }
  return descriptors
}

function readDirectory(path: string): string[] {
  try {
    return readdirSync(path).sort()
  } catch {
    return []
  }
}

function inspectReceivedBlob(
  root: string,
  manifest: LoftdMigrationManifest,
  descriptor: LoftdMigrationBlobDescriptor
): 'absent' | 'matching' | 'conflict' {
  return inspectLoftdMigrationFinalFile(
    getLoftdMigrationReceivedBlobPath(root, manifest, descriptor),
    descriptor
  )
}

function receivedBlobsDirectory(root: string, manifest: LoftdMigrationRequestIdentity): string {
  return join(root, RECEIVED_DIRECTORY, loftdMigrationStagingKey(manifest))
}

function stagedBlobPath(
  root: string,
  manifest: LoftdMigrationManifest,
  descriptor: LoftdMigrationBlobDescriptor
): string {
  return join(
    loftdMigrationStagingDirectory(root, manifest),
    descriptor.blobKind,
    `${descriptor.key}.${descriptor.sha256}.${descriptor.byteLength}.part`
  )
}
