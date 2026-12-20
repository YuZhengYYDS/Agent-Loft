import { authoringManifestPathSync } from '../../../shared/project-file-paths'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { PLUGIN_DOT_DIR } from '../../../shared/plugins/manifest/plugin-sdk-names'

/**
 * The plugin folder `cwd` is in: the nearest directory holding `agent-loft-plugin.json`, looking up no
 * further than the repository root (the first directory with `.git`).
 */
export function enclosingPluginFolder(
  cwd: string,
  exists: (path: string) => boolean = existsSync
): string | null {
  for (let dir = cwd; ; dir = dirname(dir)) {
    if (exists(authoringManifestPathSync(dir, exists))) {
      return dir
    }
    if (exists(join(dir, '.git')) || dirname(dir) === dir) {
      return null
    }
  }
}

/** Where shots go without --out: beside the plugin, as `dev watch --shot` writes them. */
export function defaultPluginShotsDir(
  cwd: string,
  exists: (path: string) => boolean = existsSync
): string {
  return join(enclosingPluginFolder(cwd, exists) ?? cwd, PLUGIN_DOT_DIR, 'shots')
}
