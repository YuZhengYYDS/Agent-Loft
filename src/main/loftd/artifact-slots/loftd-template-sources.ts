import { dirname, join } from 'node:path'
import {
  ORCAD_TEMPLATE_TARGETS_DIR,
  isLoftdExecutableArtifact,
  loftdArtifactFilenames,
  loftdTemplateCommonFilenames,
  loftdTemplatePackagedRipgrep,
  loftdTemplateTargetFilenames
} from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import {
  loftdStandaloneArtifactFilenames,
  loftdStandaloneTemplateCommonFilenames,
  loftdStandaloneTemplateTargetFilenames
} from '../../../shared/remote-runtime/loftd-distribution/loftd-standalone-artifacts'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import type { ArtifactSource, ExpectedSha256 } from './loftd-artifact-source-verification'
import {
  isStandaloneBunTemplateManifest,
  resolveManifestTarget,
  type LoftdTemplateManifest
} from './loftd-template-manifest'
import { LoftdHostUnsupportedError } from '../diagnostics/loftd-host-unavailable'

export function resolveTemplateArtifactSources(
  templateDir: string,
  target: NodeRuntimeTarget,
  manifest: LoftdTemplateManifest,
  mobileWebAssets: readonly string[]
): ArtifactSource[] {
  const resolvedTarget = resolveManifestTarget(manifest, target)
  const targetDir = join(templateDir, ORCAD_TEMPLATE_TARGETS_DIR, resolvedTarget)
  const targetManifest = manifest.targets[resolvedTarget]
  if (!targetManifest) {
    if (isStandaloneBunTemplateManifest(manifest) && target === 'linux-x64-glibc217') {
      throw new LoftdHostUnsupportedError(
        'This host has Linux glibc below 2.28, which the standalone Agent Loft server does not support (minimum glibc 2.28 required).'
      )
    }
    throw new LoftdHostUnsupportedError(`Packaged orcad template does not support ${target}`)
  }
  const packagedRipgrep = loftdTemplatePackagedRipgrep(
    manifest.schemaVersion,
    resolvedTarget,
    targetManifest.packagedRipgrep
  )
  const standalone = isStandaloneBunTemplateManifest(manifest)
  const shared = manifest.packagedCommonPaths
  const targetFiles = new Set(
    standalone
      ? loftdStandaloneTemplateTargetFilenames(resolvedTarget)
      : loftdTemplateTargetFilenames(resolvedTarget)
  )
  const allFilenames = standalone
    ? loftdStandaloneArtifactFilenames(resolvedTarget, mobileWebAssets)
    : loftdArtifactFilenames(resolvedTarget, mobileWebAssets)
  const required = allFilenames.map((filename) => {
    const rel = shared && Object.hasOwn(shared, filename) ? shared[filename] : undefined
    const root =
      rel || filename === packagedRipgrep
        ? dirname(templateDir)
        : targetFiles.has(filename)
          ? targetDir
          : templateDir
    return {
      filename,
      path: join(root, ...(rel ?? filename).split('/')),
      executable: isLoftdExecutableArtifact(filename)
    }
  })
  if (!targetManifest.browserName) {
    return required
  }
  return [
    ...required,
    {
      filename: targetManifest.browserName,
      path: join(
        targetManifest.packagedBrowser ? dirname(templateDir) : targetDir,
        targetManifest.browserName
      ),
      executable: true
    }
  ]
}

export function resolveExpectedTemplateSha256(
  target: NodeRuntimeTarget,
  manifest: LoftdTemplateManifest,
  mobileWebAssets: readonly string[]
): Map<string, ExpectedSha256> {
  const resolvedTarget = resolveManifestTarget(manifest, target)
  const targetManifest = manifest.targets[resolvedTarget]
  if (!targetManifest) {
    if (isStandaloneBunTemplateManifest(manifest) && target === 'linux-x64-glibc217') {
      throw new LoftdHostUnsupportedError(
        'This host has Linux glibc below 2.28, which the standalone Agent Loft server does not support (minimum glibc 2.28 required).'
      )
    }
    throw new LoftdHostUnsupportedError(`Packaged orcad template does not support ${target}`)
  }
  const standalone = isStandaloneBunTemplateManifest(manifest)
  const expected = new Map<string, ExpectedSha256>()
  const commonFiles = standalone
    ? loftdStandaloneTemplateCommonFilenames(mobileWebAssets)
    : loftdTemplateCommonFilenames(mobileWebAssets)
  for (const filename of commonFiles) {
    const sha256 = manifest.commonSha256[filename]
    if (!sha256) {
      throw new Error(`Packaged orcad template manifest omits ${filename}`)
    }
    expected.set(filename, { sha256, label: `orcad template ${filename}` })
  }
  const targetFiles = standalone
    ? loftdStandaloneTemplateTargetFilenames(resolvedTarget)
    : loftdTemplateTargetFilenames(resolvedTarget)
  for (const filename of targetFiles) {
    const sha256 = targetManifest.files[filename]
    if (!sha256) {
      throw new Error(`Packaged orcad template manifest omits ${target} ${filename}`)
    }
    expected.set(filename, { sha256, label: `${target} ${filename}` })
  }
  if (targetManifest.browserName && targetManifest.browserSha256) {
    if (expected.has(targetManifest.browserName)) {
      throw new Error(`Packaged orcad template ${target} browser name collides with a slot file`)
    }
    expected.set(targetManifest.browserName, {
      sha256: targetManifest.browserSha256,
      label: `${target} browser`
    })
  }
  return expected
}
