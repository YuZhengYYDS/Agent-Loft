import { join } from 'node:path'
import type { BundledSkillObserved } from '../../../shared/skills/bundled/bundled-skill-plan'
import type { BundledSkillFilesystem } from './bundled-skill-filesystem'
import { LEGACY_SKILL_DIGESTS_FOLDER } from '../../../shared/legacy/orca-persisted-names'
import { LOFT_HOME_NAMES } from '../../../shared/loft-persisted-names'

const SHA256_HEX = /^[0-9a-f]{64}$/u

/**
 * Why on the planned host's disk, not in userData: every Agent Loft build on a host (installed app,
 * dev builds, a CLI, a paired server) shares one skills folder but has its own userData. A build
 * reads what the others wrote, so a copy a newer build installed is not mistaken for a user edit.
 */
export const WRITTEN_DIGESTS_FOLDER: string = LOFT_HOME_NAMES.skillDigests
// legacy-read: Agent Loft <=1.7.x recorded digests here (remote hosts); startup moves the local folder.
export const LEGACY_WRITTEN_DIGESTS_FOLDER = LEGACY_SKILL_DIGESTS_FOLDER

function writtenDigestPath(
  homeDirectory: string,
  name: string,
  digest: string,
  folder = WRITTEN_DIGESTS_FOLDER
): string {
  return join(homeDirectory, '.agents', folder, name, digest)
}

/** Whether some Agent Loft build on this host installed `SKILL.md` text with this digest. */
export async function wasBundledSkillDigestWritten(
  filesystem: BundledSkillFilesystem,
  homeDirectory: string,
  name: string,
  digest: string
): Promise<boolean> {
  if (!SHA256_HEX.test(digest)) {
    return false
  }
  for (const folder of [WRITTEN_DIGESTS_FOLDER, LEGACY_WRITTEN_DIGESTS_FOLDER]) {
    const stat = await filesystem.stat(writtenDigestPath(homeDirectory, name, digest, folder))
    if (stat?.kind === 'directory') {
      return true
    }
  }
  return false
}

/** One empty marker folder per digest: idempotent, append-only, and safe for concurrent builds. */
export async function recordBundledSkillDigestWritten(
  filesystem: BundledSkillFilesystem,
  homeDirectory: string,
  name: string,
  digest: string
): Promise<void> {
  if (!SHA256_HEX.test(digest)) {
    return
  }
  // Best effort: a missing marker only means another build may ask about this copy once.
  await filesystem
    .ensureDirectory(writtenDigestPath(homeDirectory, name, digest))
    .catch(() => undefined)
}

/** SKILL.md bytes this build never shipped but some Agent Loft build on this host wrote: not a user edit. */
export async function isOtherBuildCopy(
  filesystem: BundledSkillFilesystem,
  destination: { homeDirectory: string },
  source: { name: string; releasedDigests: readonly string[] },
  observed: BundledSkillObserved
): Promise<boolean> {
  // Other entries are not Agent Loft's; a known older release stays an update to ask about.
  return (
    observed.kind === 'folder' &&
    observed.skillDigest !== null &&
    !source.releasedDigests.includes(observed.skillDigest) &&
    (await wasBundledSkillDigestWritten(
      filesystem,
      destination.homeDirectory,
      source.name,
      observed.skillDigest
    ))
  )
}
