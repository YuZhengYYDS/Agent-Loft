// Node-only discovery. A malformed, unreadable or dangling primary must never select legacy code.
import { lstatSync } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { LEGACY_PLUGIN_MANIFEST_FILE, LEGACY_REPO_CONFIG_FILE } from './legacy/orca-persisted-names'
import { OLD_PLUGIN_MANIFEST_FILE_MESSAGE } from './plugins/manifest/plugin-sdk-names'

export const projectFile = 'agent-loft.yaml'
// Remove in 1.8.0: only its existence is checked, to tell repositories that still have it to rename it.
export const unreadProjectFile = LEGACY_REPO_CONFIG_FILE
// The second name is only detected, to refuse a <=1.7.x plugin folder with a clear message.
export const manifestFiles = ['agent-loft-plugin.json', LEGACY_PLUGIN_MANIFEST_FILE] as const
type Names = typeof manifestFiles
const warned = new Set<string>()

export function preferredName(
  root: string,
  names: Names,
  primary: boolean,
  legacy: boolean
): string {
  const key = resolve(root, names[0])
  if (primary && legacy && !warned.has(key)) {
    warned.add(key)
    console.warn(`Both configuration files exist in ${root}. Using only ${names[0]}.`)
  }
  return !primary && legacy ? names[1] : names[0]
}

function present(path: string): boolean {
  try {
    return !!lstatSync(path, { throwIfNoEntry: false })
  } catch {
    return true
  }
}

export function legacyManifestMessage(dir: string): string {
  return `${OLD_PLUGIN_MANIFEST_FILE_MESSAGE} (${dir}). Rename the file (mv ${manifestFiles[1]} ${manifestFiles[0]} in that folder) and update the plugin's other old names, then try again.`
}

/** A new install source (a Git repository or catalog entry) that still ships only the old manifest. */
export function legacySourceManifestMessage(source: string): string {
  return `${OLD_PLUGIN_MANIFEST_FILE_MESSAGE} (${source}). Its author must rename the file (git mv ${manifestFiles[1]} ${manifestFiles[0]}) and update the plugin's other old names; then install it again.`
}

/** Every plugin folder, installed or not: only agent-loft-plugin.json counts. */
export function authoringManifestPathSync(dir: string, exists = present): string {
  const [current, legacy] = manifestFiles.map((name) => join(dir, name))
  if (!exists(current) && exists(legacy)) {
    throw new Error(legacyManifestMessage(dir))
  }
  return current
}

export async function authoringManifestPath(dir: string): Promise<string> {
  const [current, legacy] = await Promise.all(
    manifestFiles.map((name) =>
      lstat(join(dir, name)).then(
        () => true,
        (error: NodeJS.ErrnoException) => error.code !== 'ENOENT'
      )
    )
  )
  if (!current && legacy) {
    throw new Error(legacyManifestMessage(dir))
  }
  return join(dir, manifestFiles[0])
}
