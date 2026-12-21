import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import {
  isLoftdLauncherFilename,
  isLoftdServerEntryFilename,
  loftdLauncherBesideServerEntry
} from './loftd-slot-entry-names'
import {
  ORCAD_STANDALONE_POSIX_EXECUTABLE,
  LOFTD_STANDALONE_WINDOWS_EXECUTABLE
} from './loftd-standalone-executable'

export const LOFTD_BUILD_HASH_LENGTH = 16
export const LOFTD_BUILD_HASH_FILENAME = '.build-hash'

const BUILD_HASH_RE = /^[0-9a-f]{16}$/

/** The launcher embeds its server digest, keeping the hash older clients calculate. */
export function hashLoftdLauncher(entryPath: string): string {
  const dir = dirname(entryPath)
  const candidates = isLoftdLauncherFilename(basename(entryPath))
    ? [
        join(dir, ORCAD_STANDALONE_POSIX_EXECUTABLE),
        join(dir, LOFTD_STANDALONE_WINDOWS_EXECUTABLE),
        entryPath
      ]
    : [entryPath]
  let entry: string | undefined
  let lastError: unknown
  for (const candidate of candidates) {
    try {
      entry = realpathSync(candidate)
      break
    } catch (error) {
      lastError = error
    }
  }
  if (entry === undefined) {
    throw lastError
  }
  const entryName = basename(entry)
  const isStandalone =
    entryName === ORCAD_STANDALONE_POSIX_EXECUTABLE ||
    entryName === LOFTD_STANDALONE_WINDOWS_EXECUTABLE
  const launcher = isLoftdServerEntryFilename(entryName)
    ? join(dirname(entry), loftdLauncherBesideServerEntry(entryName))
    : entry
  const hashFile = join(dirname(entry), LOFTD_BUILD_HASH_FILENAME)
  const filesToRead = isStandalone ? [hashFile, launcher] : [launcher]
  for (const file of filesToRead) {
    try {
      const content = readFileSync(file)
      if (file === hashFile) {
        const precomputed = content.toString('utf8').trim().toLowerCase()
        if (BUILD_HASH_RE.test(precomputed)) {
          return precomputed
        }
        continue
      }
      return createHash('sha256').update(content).digest('hex').slice(0, LOFTD_BUILD_HASH_LENGTH)
    } catch (error) {
      if (file === launcher) {
        throw error
      }
    }
  }
  throw lastError
}
