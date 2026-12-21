import { join } from 'node:path'
import { LEGACY_ARTIFACT_CACHE_DIR } from '../../../shared/legacy/orca-persisted-names'
import { PROFILE_FILE_NAMES } from '../../../shared/loft-persisted-names'

export function loftdArtifactCacheRoot(userDataPath: string): string {
  return join(userDataPath, PROFILE_FILE_NAMES.loftdArtifacts)
}

/** A 1.7.x terminal daemon can keep running from this folder after the update, so it is never moved. */
export function legacyLoftdArtifactCacheRoot(userDataPath: string): string {
  return join(userDataPath, LEGACY_ARTIFACT_CACHE_DIR)
}
