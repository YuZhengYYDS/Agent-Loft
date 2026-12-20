import {
  authoringManifestPath,
  manifestFiles,
  selectedPath
} from '../../../shared/project-file-paths'
import { createReadStream } from 'node:fs'
import { PLUGIN_MANIFEST_FILENAME } from '../../../shared/plugins/manifest/plugin-manifest'
import { withoutByteOrderMark } from '../../../shared/text/byte-order-mark'

// Bound startup/preview metadata reads independently of artifact payload sizes.
export const PLUGIN_MANIFEST_MAX_BYTES = 1024 * 1024

/** The manifest text with any BOM kept, for strict checks that must reject what older Orca cannot read. */
export async function readPluginManifestFileText(rootDir: string): Promise<string> {
  const chunks: Buffer[] = []
  let totalBytes = 0
  const stream = createReadStream(await selectedPath(rootDir, manifestFiles))
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    totalBytes += bytes.byteLength
    if (totalBytes > PLUGIN_MANIFEST_MAX_BYTES) {
      throw new Error(`${PLUGIN_MANIFEST_FILENAME} exceeds ${PLUGIN_MANIFEST_MAX_BYTES} bytes`)
    }
    chunks.push(bytes)
  }
  return Buffer.concat(chunks, totalBytes).toString('utf8')
}

export async function readPluginManifestText(rootDir: string): Promise<string> {
  // Why strip here: every caller parses this text as JSON, and an editor's BOM is not a syntax error.
  return withoutByteOrderMark(await readPluginManifestFileText(rootDir))
}

/** Why one check: the CLI and Settings both add dev folders, and discovery loads every stored one. */
export async function newDevFolderManifestError(
  path: string,
  legacyDevPluginPaths: readonly string[]
): Promise<string | null> {
  if (legacyDevPluginPaths.includes(path)) {
    return null
  }
  return authoringManifestPath(path).then(
    () => null,
    (error: unknown) => (error instanceof Error ? error.message : String(error))
  )
}

/** A dev folder discovery lists as invalid, with the rename hint, instead of loading it. */
export async function refusedLegacyDevFolder(
  path: string,
  legacyDevPluginPaths: readonly string[] = []
): Promise<{ pluginKey?: string; rootDir: string; error: string; isDev: boolean } | null> {
  const error = await newDevFolderManifestError(path, legacyDevPluginPaths)
  return error ? { rootDir: path, error, isDev: true } : null
}
