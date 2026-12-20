import { createHash, type Hash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { LEGACY_PLUGIN_TREE_HASH_DOMAIN } from '../../shared/legacy/orca-persisted-names'
import { pluginPathSegmentError } from '../../shared/plugins/installation/plugin-path-safety'
import {
  MAX_PLUGIN_FILES,
  MAX_PLUGIN_TOTAL_BYTES,
  PLUGIN_TREE_HASH_DOMAIN
} from '../plugins/artifacts/plugin-content-hash'

// Sync because the startup runner is; installed trees only (no dev-folder skips, no `only`).
type TreeHashes = { ok: true; current: string; legacy: string } | { ok: false; error: string }

function framedLength(length: number): Buffer {
  const bytes = Buffer.allocUnsafe(8)
  bytes.writeBigUInt64BE(BigInt(length))
  return bytes
}

/** `hashPluginTree` for installed trees, in both domains from one read. */
export function hashPluginTreeBothDomainsSync(root: string): TreeHashes {
  const files: { path: string; size: number }[] = []
  let entries = 0
  let bytes = 0
  const visit = (dir: string): string | null => {
    const names = readdirSync(dir).sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
    for (const name of names) {
      if (dir === root && name === '.git') {
        continue
      }
      const segmentError = pluginPathSegmentError(name)
      if (segmentError) {
        return `unsafe plugin path segment "${name}": ${segmentError}`
      }
      const full = join(dir, name)
      const stat = lstatSync(full)
      entries += 1
      if (entries > MAX_PLUGIN_FILES) {
        return `plugin exceeds the ${MAX_PLUGIN_FILES}-entry limit`
      }
      if (stat.isSymbolicLink()) {
        return `symlink not allowed in plugin content: ${relative(root, full)}`
      }
      if (stat.isDirectory()) {
        const error = visit(full)
        if (error) {
          return error
        }
      } else if (stat.isFile()) {
        bytes += stat.size
        if (bytes > MAX_PLUGIN_TOTAL_BYTES) {
          return `plugin exceeds the ${MAX_PLUGIN_TOTAL_BYTES}-byte limit`
        }
        files.push({ path: full, size: stat.size })
      } else {
        return `unsupported plugin entry type: ${relative(root, full)}`
      }
    }
    return null
  }
  try {
    const error = visit(root)
    if (error) {
      return { ok: false, error }
    }
    const hashes: Hash[] = [
      createHash('sha256').update(PLUGIN_TREE_HASH_DOMAIN),
      createHash('sha256').update(LEGACY_PLUGIN_TREE_HASH_DOMAIN)
    ]
    for (const file of files) {
      const rel = relative(root, file.path).replaceAll('\\', '/')
      const content = readFileSync(file.path)
      if (content.byteLength !== file.size) {
        return { ok: false, error: `plugin file changed while hashing: ${file.path}` }
      }
      for (const hash of hashes) {
        hash.update(framedLength(Buffer.byteLength(rel, 'utf8')))
        hash.update(rel, 'utf8')
        hash.update(framedLength(file.size))
        hash.update(content)
      }
    }
    return { ok: true, current: hashes[0]!.digest('hex'), legacy: hashes[1]!.digest('hex') }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
