// Fsync staged appends, verify retried ranges, and commit digest-checked files by hard link.
import { LOFTD_MIGRATION_STAGING_DIR } from '../../../../shared/loft-persisted-names'
import { createHash } from 'node:crypto'
import {
  closeSync,
  existsSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  rmSync,
  statSync,
  writeSync
} from 'node:fs'
import { join } from 'node:path'
import type { LoftdMigrationManifest } from '../../../../shared/loftd-migration/loftd-migration-manifest'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'

export const LOFTD_MIGRATION_STAGING_DIRECTORY = LOFTD_MIGRATION_STAGING_DIR

/** Selects error codes such as loftd_migration_<channel>_offset_invalid. */
export type LoftdMigrationStagingChannel = 'snapshot' | 'blob'

export type LoftdMigrationRequestIdentity = { migrationId: string; manifestSha256: string }

export type LoftdMigrationStagedContent = { sha256: string; byteLength: number }

export type LoftdMigrationStagedChunk = {
  channel: LoftdMigrationStagingChannel
  path: string
  offset: number
  bytes: Buffer
  byteLength: number
}

/** Retried ranges must match; returns staged size. */
export function appendLoftdMigrationStagedChunk(chunk: LoftdMigrationStagedChunk): number {
  const { channel, path, offset, bytes } = chunk
  const descriptorFd = openStagedFile(path)
  try {
    const size = statSync(path).size
    if (offset > size || offset + bytes.length > chunk.byteLength) {
      throw new Error(`loftd_migration_${channel}_offset_invalid`)
    }
    if (offset < size) {
      if (offset + bytes.length > size) {
        throw new Error(`loftd_migration_${channel}_offset_invalid`)
      }
      const existing = Buffer.alloc(bytes.length)
      const read = readSync(descriptorFd, existing, 0, existing.length, offset)
      if (read !== bytes.length || !existing.equals(bytes)) {
        throw new Error(`loftd_migration_${channel}_retry_mismatch`)
      }
      return size
    }
    const written = writeSync(descriptorFd, bytes, 0, bytes.length, offset)
    if (written !== bytes.length) {
      throw new Error(`loftd_migration_${channel}_write_incomplete`)
    }
    fsyncSync(descriptorFd)
    return size + bytes.length
  } finally {
    closeSync(descriptorFd)
  }
}

export function loftdMigrationStagedFileSize(path: string, byteLength: number): number {
  try {
    return Math.min(statSync(path).size, byteLength)
  } catch {
    return 0
  }
}

export function loftdMigrationFileMatches(
  path: string,
  expected: LoftdMigrationStagedContent
): boolean {
  try {
    const bytes = readFileSync(path)
    return (
      bytes.length === expected.byteLength &&
      createHash('sha256').update(bytes).digest('hex') === expected.sha256
    )
  } catch {
    return false
  }
}

export function inspectLoftdMigrationFinalFile(
  path: string | null,
  expected: LoftdMigrationStagedContent
): 'absent' | 'matching' | 'conflict' {
  if (!path || !existsSync(path)) {
    return 'absent'
  }
  return loftdMigrationFileMatches(path, expected) ? 'matching' : 'conflict'
}

/** An identical final file makes a retried hard-link commit succeed; different bytes refuse. */
export function linkLoftdMigrationStagedFile(args: {
  stagedPath: string
  finalPath: string
  expected: LoftdMigrationStagedContent
  conflictError: string
}): void {
  if (inspectLoftdMigrationFinalFile(args.finalPath, args.expected) !== 'matching') {
    try {
      linkSync(args.stagedPath, args.finalPath)
    } catch (error) {
      const finalStatus = inspectLoftdMigrationFinalFile(args.finalPath, args.expected)
      if (finalStatus === 'conflict') {
        throw new Error(args.conflictError)
      }
      if (finalStatus !== 'matching') {
        throw error
      }
    }
  }
  rmSync(args.stagedPath, { force: true })
}

export function loftdMigrationStagingDirectory(
  root: string,
  manifest: LoftdMigrationManifest
): string {
  return join(root, LOFTD_MIGRATION_STAGING_DIRECTORY, loftdMigrationStagingKey(manifest))
}

export function ensureLoftdMigrationDirectory(path: string): void {
  mkdirSync(path, { recursive: true, mode: 0o700 })
}

export function removeLoftdMigrationStagingDirectory(
  root: string,
  manifest: LoftdMigrationManifest
): void {
  rmSync(loftdMigrationStagingDirectory(root, manifest), { recursive: true, force: true })
  syncDirectoryDurablySync(join(root, LOFTD_MIGRATION_STAGING_DIRECTORY))
}

export function pruneLoftdMigrationStagingDirectories(
  root: string,
  stagedManifests: readonly LoftdMigrationManifest[]
): void {
  pruneLoftdMigrationKeyedDirectories(
    join(root, LOFTD_MIGRATION_STAGING_DIRECTORY),
    stagedManifests
  )
}

export function pruneLoftdMigrationKeyedDirectories(
  parent: string,
  retainedMigrations: readonly LoftdMigrationRequestIdentity[]
): void {
  const retained = new Set(retainedMigrations.map(loftdMigrationStagingKey))
  let entries: string[]
  try {
    entries = readdirSync(parent)
  } catch {
    return
  }
  for (const entry of entries) {
    if (/^[a-f0-9]{32}$/.test(entry) && !retained.has(entry)) {
      rmSync(join(parent, entry), { recursive: true, force: true })
    }
  }
}

/** Refuse through the channel's error if its staged manifest does not match. */
export function requireStagedLoftdMigrationManifest(
  staged: LoftdMigrationManifest | null,
  request: LoftdMigrationRequestIdentity,
  notStagedError: string
): LoftdMigrationManifest {
  if (
    !staged ||
    staged.migrationId !== request.migrationId ||
    staged.manifestSha256 !== request.manifestSha256
  ) {
    throw new Error(notStagedError)
  }
  return staged
}

export function loftdMigrationStagingKey(manifest: LoftdMigrationRequestIdentity): string {
  return createHash('sha256')
    .update(`${manifest.migrationId}\0${manifest.manifestSha256}`)
    .digest('hex')
    .slice(0, 32)
}

function openStagedFile(path: string): number {
  try {
    return openSync(path, 'r+')
  } catch {
    try {
      return openSync(path, 'wx+', 0o600)
    } catch {
      return openSync(path, 'r+')
    }
  }
}
