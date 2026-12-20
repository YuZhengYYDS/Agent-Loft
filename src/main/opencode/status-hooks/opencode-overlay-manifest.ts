import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { safeRemoveOverlay } from '../../pty/scrollback/overlay-mirror'
import { LEGACY_OPENCODE_OVERLAY_MANIFEST_FILE } from '../../../shared/legacy/orca-persisted-names'
import { LOFT_HIDDEN_FILE_NAMES } from '../../../shared/loft-persisted-names'
import { adoptLegacyFile } from '../../legacy-migration/legacy-moves'

export const OPENCODE_OVERLAY_MANIFEST_FILE = LOFT_HIDDEN_FILE_NAMES.opencodeOverlayManifest

/** The manifest's path; a 1.7.x overlay's manifest is moved to the 1.8.0 name first. */
export function openCodeOverlayManifestPath(overlayDir: string): string {
  return adoptLegacyFile(
    overlayDir,
    LEGACY_OPENCODE_OVERLAY_MANIFEST_FILE,
    OPENCODE_OVERLAY_MANIFEST_FILE
  )
}
export type OpenCodeOverlayManifest = {
  topLevelEntries: string[]
  pluginEntries: string[]
  sourceConfigDir?: string
}

export function readOpenCodeOverlayManifest(overlayDir: string): OpenCodeOverlayManifest {
  const empty = { topLevelEntries: [], pluginEntries: [] }
  try {
    const parsed: unknown = JSON.parse(
      readFileSync(openCodeOverlayManifestPath(overlayDir), 'utf8')
    )
    if (!parsed || typeof parsed !== 'object') {
      return empty
    }
    return {
      ...('sourceConfigDir' in parsed && typeof parsed.sourceConfigDir === 'string'
        ? { sourceConfigDir: parsed.sourceConfigDir }
        : {}),
      topLevelEntries:
        'topLevelEntries' in parsed && Array.isArray(parsed.topLevelEntries)
          ? parsed.topLevelEntries.filter((entry): entry is string => typeof entry === 'string')
          : [],
      pluginEntries:
        'pluginEntries' in parsed && Array.isArray(parsed.pluginEntries)
          ? parsed.pluginEntries.filter((entry): entry is string => typeof entry === 'string')
          : []
    }
  } catch {
    return empty
  }
}

export function writeOpenCodeOverlayManifest(
  overlayDir: string,
  manifest: OpenCodeOverlayManifest
): void {
  writeFileSync(
    join(overlayDir, OPENCODE_OVERLAY_MANIFEST_FILE),
    `${JSON.stringify(manifest, null, 2)}\n`
  )
}

export function clearOpenCodeOverlayManifestEntries(
  overlayDir: string,
  manifest: OpenCodeOverlayManifest,
  pluginFileName: string
): void {
  for (const entryName of manifest.topLevelEntries) {
    safeRemoveOverlay(join(overlayDir, entryName), overlayDir)
  }
  const overlayPluginsDir = join(overlayDir, 'plugins')
  for (const entryName of manifest.pluginEntries) {
    if (entryName === pluginFileName) {
      continue
    }
    safeRemoveOverlay(join(overlayPluginsDir, entryName), overlayPluginsDir)
  }
}
