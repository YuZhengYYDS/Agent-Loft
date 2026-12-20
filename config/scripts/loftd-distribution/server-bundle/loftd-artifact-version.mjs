import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ORCAD_MOBILE_WEB_MANIFEST,
  ORCAD_VERSION,
  loftdArtifactFilenames
} from '../../../../src/shared/remote-runtime/loftd-distribution/loftd-artifacts.ts'
import { loftdStandaloneArtifactFilenames } from '../../../../src/shared/remote-runtime/loftd-distribution/loftd-standalone-artifacts.ts'
import { readLoftdMobileWebAssetFilenames } from './loftd-mobile-web-bundle.mjs'

/** The runtime enters through `.runtime-node`'s executableSha256 string, never its bytes (design D2). */
export function computeLoftdFullVersion(
  artifactDir,
  { target, agentBrowserFilename, standalone = false }
) {
  const hash = createHash('sha256')
  // Agent Loft builds no mobile page; a package made before 1.7.1 may still carry one.
  const mobileWebAssets = existsSync(join(artifactDir, ORCAD_MOBILE_WEB_MANIFEST))
    ? readLoftdMobileWebAssetFilenames(artifactDir)
    : null
  const filenames = standalone
    ? loftdStandaloneArtifactFilenames(target, mobileWebAssets)
    : loftdArtifactFilenames(target, mobileWebAssets ?? [])
  for (const filename of filenames) {
    const artifactPath = join(artifactDir, filename)
    if (!existsSync(artifactPath)) {
      const manifestFile = standalone
        ? 'src/shared/remote-runtime/loftd-distribution/loftd-standalone-artifacts.ts'
        : 'src/shared/remote-runtime/loftd-distribution/loftd-artifacts.ts'
      throw new Error(
        `orcad declares ${filename} in ${standalone ? 'STANDALONE_COMMON_FILES' : 'ORCAD_ARTIFACTS'} ` +
          `but never emitted it. Add the build step, or drop it from ${manifestFile}.`
      )
    }
    hash.update(readFileSync(artifactPath))
  }
  if (agentBrowserFilename && existsSync(join(artifactDir, agentBrowserFilename))) {
    hash.update(readFileSync(join(artifactDir, agentBrowserFilename)))
  }
  return `${ORCAD_VERSION}+${hash.digest('hex').slice(0, 12)}`
}
