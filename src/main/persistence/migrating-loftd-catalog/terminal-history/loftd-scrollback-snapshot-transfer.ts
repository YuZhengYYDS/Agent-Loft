import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { LoftdMigrationManifest } from '../../../../shared/loftd-migration/loftd-migration-manifest'
import {
  decodeLoftdMigrationSnapshotChunk,
  type LoftdMigrationSnapshotChunkRequest,
  type LoftdMigrationSnapshotChunkResult,
  type LoftdMigrationSnapshotUploadState,
  type LoftdMigrationTerminalScrollbackSnapshot
} from '../../../../shared/loftd-migration/loftd-migration-scrollback'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  getTerminalScrollbackSnapshotPath,
  getTerminalScrollbackSnapshotRoot,
  type TerminalScrollbackSnapshotStorage
} from '../../../pty/scrollback/terminal-scrollback-snapshots'
import {
  appendLoftdMigrationStagedChunk,
  ensureLoftdMigrationDirectory,
  inspectLoftdMigrationFinalFile,
  linkLoftdMigrationStagedFile,
  loftdMigrationFileMatches,
  loftdMigrationStagedFileSize,
  loftdMigrationStagingDirectory,
  pruneLoftdMigrationStagingDirectories,
  removeLoftdMigrationStagingDirectory,
  requireStagedLoftdMigrationManifest
} from '../blob-transfer/loftd-migration-staged-file'

/** Only the staged manifest's snapshots may receive chunks; retried ranges must match. */
export function stageLoftdMigrationSnapshotChunk(args: {
  stagedManifest: LoftdMigrationManifest | null
  storage: TerminalScrollbackSnapshotStorage
  request: LoftdMigrationSnapshotChunkRequest
}): LoftdMigrationSnapshotChunkResult {
  const manifest = requireStagedLoftdMigrationManifest(
    args.stagedManifest,
    args.request,
    'orcad_migration_snapshot_catalog_not_staged'
  )
  const descriptor = requireDescriptor(manifest, args.request.ref)
  const bytes = decodeLoftdMigrationSnapshotChunk(args.request.bytesBase64)
  ensureLoftdMigrationDirectory(stagingDirectory(args.storage, manifest))
  const acknowledgedOffset = appendLoftdMigrationStagedChunk({
    channel: 'snapshot',
    path: stagedSnapshotPath(args.storage, manifest, descriptor),
    offset: args.request.offset,
    bytes,
    byteLength: descriptor.byteLength
  })
  return {
    migrationId: args.request.migrationId,
    manifestSha256: args.request.manifestSha256,
    ref: args.request.ref,
    acknowledgedOffset
  }
}

export function inspectLoftdMigrationSnapshotUploads(
  manifest: LoftdMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): LoftdMigrationSnapshotUploadState[] | undefined {
  const snapshots = manifest.payload.dormantState?.terminalScrollbackSnapshots ?? []
  if (snapshots.length === 0) {
    return undefined
  }
  return snapshots.map((descriptor) => ({
    ...descriptor,
    receivedBytes:
      inspectFinalSnapshot(storage, descriptor) === 'matching'
        ? descriptor.byteLength
        : loftdMigrationStagedFileSize(
            stagedSnapshotPath(storage, manifest, descriptor),
            descriptor.byteLength
          )
  }))
}

export function assertLoftdMigrationSnapshotsReady(
  manifest: LoftdMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  for (const upload of inspectLoftdMigrationSnapshotUploads(manifest, storage) ?? []) {
    const finalStatus = inspectFinalSnapshot(storage, upload)
    if (finalStatus === 'conflict') {
      throw new Error(`orcad_migration_snapshot_destination_conflict:${upload.ref}`)
    }
    if (upload.receivedBytes !== upload.byteLength) {
      throw new Error(`orcad_migration_snapshot_incomplete:${upload.ref}`)
    }
    const path =
      finalStatus === 'matching'
        ? getTerminalScrollbackSnapshotPath(upload.ref, storage)
        : stagedSnapshotPath(storage, manifest, upload)
    if (!path || !loftdMigrationFileMatches(path, upload)) {
      throw new Error(`orcad_migration_snapshot_digest_mismatch:${upload.ref}`)
    }
  }
}

export function commitLoftdMigrationSnapshots(
  manifest: LoftdMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  const snapshots = manifest.payload.dormantState?.terminalScrollbackSnapshots ?? []
  assertLoftdMigrationSnapshotsReady(manifest, storage)
  const root = getTerminalScrollbackSnapshotRoot(storage)
  mkdirSync(root, { recursive: true, mode: 0o700 })
  for (const descriptor of snapshots) {
    const finalPath = getTerminalScrollbackSnapshotPath(descriptor.ref, storage)
    if (!finalPath) {
      throw new Error('orcad_migration_snapshot_ref_invalid')
    }
    linkLoftdMigrationStagedFile({
      stagedPath: stagedSnapshotPath(storage, manifest, descriptor),
      finalPath,
      expected: descriptor,
      conflictError: `orcad_migration_snapshot_destination_conflict:${descriptor.ref}`
    })
  }
  syncDirectoryDurablySync(root)
  removeLoftdMigrationStagingDirectory(root, manifest)
}

export function abortLoftdMigrationSnapshots(
  manifest: LoftdMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  removeLoftdMigrationStagingDirectory(getTerminalScrollbackSnapshotRoot(storage), manifest)
}

export function pruneLoftdMigrationSnapshotStaging(
  stagedManifests: readonly LoftdMigrationManifest[],
  storage: TerminalScrollbackSnapshotStorage
): void {
  pruneLoftdMigrationStagingDirectories(getTerminalScrollbackSnapshotRoot(storage), stagedManifests)
}

function requireDescriptor(
  manifest: LoftdMigrationManifest,
  ref: string
): LoftdMigrationTerminalScrollbackSnapshot {
  const descriptor = manifest.payload.dormantState?.terminalScrollbackSnapshots?.find(
    (entry) => entry.ref === ref
  )
  if (!descriptor) {
    throw new Error('orcad_migration_snapshot_unknown')
  }
  return descriptor
}

function inspectFinalSnapshot(
  storage: TerminalScrollbackSnapshotStorage,
  descriptor: LoftdMigrationTerminalScrollbackSnapshot
): 'absent' | 'matching' | 'conflict' {
  return inspectLoftdMigrationFinalFile(
    getTerminalScrollbackSnapshotPath(descriptor.ref, storage),
    descriptor
  )
}

function stagingDirectory(
  storage: TerminalScrollbackSnapshotStorage,
  manifest: LoftdMigrationManifest
): string {
  return loftdMigrationStagingDirectory(getTerminalScrollbackSnapshotRoot(storage), manifest)
}

function stagedSnapshotPath(
  storage: TerminalScrollbackSnapshotStorage,
  manifest: LoftdMigrationManifest,
  descriptor: LoftdMigrationTerminalScrollbackSnapshot
): string {
  return join(stagingDirectory(storage, manifest), `${descriptor.ref}.${descriptor.sha256}.part`)
}
