import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  ORCAD_MOBILE_WEB_MANIFEST,
  LOFTD_SERVER_TARGET_FILENAME,
  ORCAD_VERSION,
  loftdArtifactFilenames,
  loftdMobileWebAssetFilenames
} from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import { loftdStandaloneArtifactFilenames } from '../../../shared/remote-runtime/loftd-distribution/loftd-standalone-artifacts'
import {
  COMPAT_SERVER_TARGETS,
  SERVER_TARGETS
} from '../../../shared/node-runtime/node-runtime-pin'
import { loftdAgentBrowserNativeName } from '../../../shared/remote-runtime/loftd-distribution/loftd-agent-browser-name'
import {
  LEGACY_SIDECAR_BINARY,
  LEGACY_TERMINAL_HOST_BINARY
} from '../../../shared/legacy/orca-persisted-names'

/** Hash installed bytes in the build's order; a version marker is not proof of delivery. */
export async function readLoftdArtifactIdentity(directory: string): Promise<string> {
  const hash = createHash('sha256')
  for (const filename of await listLoftdArtifactFilenames(directory)) {
    for await (const chunk of createReadStream(join(directory, filename))) {
      hash.update(chunk)
    }
  }
  return `${ORCAD_VERSION}+${hash.digest('hex').slice(0, 12)}`
}

/** The installed files the artifact identity covers, in the build's order. */
export async function listLoftdArtifactFilenames(directory: string): Promise<string[]> {
  const pathExists = (filename: string): Promise<boolean> =>
    access(join(directory, filename)).then(
      () => true,
      () => false
    )
  const standaloneBin = (await pathExists('orcad.exe'))
    ? 'orcad.exe'
    : (await pathExists('orcad'))
      ? 'orcad'
      : null
  if (standaloneBin) {
    if (await pathExists(LOFTD_SERVER_TARGET_FILENAME)) {
      const target = z
        .enum([...SERVER_TARGETS, ...COMPAT_SERVER_TARGETS])
        .parse((await readFile(join(directory, LOFTD_SERVER_TARGET_FILENAME), 'utf8')).trim())
      const platform = target.startsWith('win32-')
        ? 'win32'
        : target.startsWith('darwin-')
          ? 'darwin'
          : 'linux'
      const browser = loftdAgentBrowserNativeName(
        platform,
        target.split('-')[1] ?? '',
        target.endsWith('-musl') ? 'musl' : 'glibc'
      )
      const mobileWebAssets = (await pathExists(ORCAD_MOBILE_WEB_MANIFEST))
        ? loftdMobileWebAssetFilenames(
            await readFile(join(directory, ORCAD_MOBILE_WEB_MANIFEST), 'utf8')
          )
        : null
      const filenames = loftdStandaloneArtifactFilenames(target, mobileWebAssets)
      if (await pathExists(browser)) {
        filenames.push(browser)
      }
      return filenames
    }
    const exeSuffix = standaloneBin.endsWith('.exe') ? '.exe' : ''
    const candidates = [
      standaloneBin,
      `bin/${LEGACY_TERMINAL_HOST_BINARY}${exeSuffix}`,
      `bin/${LEGACY_SIDECAR_BINARY}${exeSuffix}`
    ]
    const present = await Promise.all(candidates.map(pathExists))
    return candidates.filter((_, index) => present[index])
  }
  const target = z
    .enum([...SERVER_TARGETS, ...COMPAT_SERVER_TARGETS])
    .parse((await readFile(join(directory, LOFTD_SERVER_TARGET_FILENAME), 'utf8')).trim())
  const platform = target.startsWith('win32-')
    ? 'win32'
    : target.startsWith('darwin-')
      ? 'darwin'
      : 'linux'
  const browser = loftdAgentBrowserNativeName(
    platform,
    target.split('-')[1] ?? '',
    target.endsWith('-musl') ? 'musl' : 'glibc'
  )
  // Older installed slots still need their original identity for comparisons.
  const assets = (await pathExists(ORCAD_MOBILE_WEB_MANIFEST))
    ? loftdMobileWebAssetFilenames(
        await readFile(join(directory, ORCAD_MOBILE_WEB_MANIFEST), 'utf8')
      )
    : []
  const filenames = loftdArtifactFilenames(target, assets)
  if (existsSync(join(directory, browser))) {
    filenames.push(browser)
  }
  return filenames
}
