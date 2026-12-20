import { readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import {
  LEGACY_AGENT_STATUS_EXTENSION_FILE,
  LEGACY_PI_MANAGED_EXTENSION_MARKER,
  LEGACY_PI_PREFILL_EXTENSION_FILE,
  LEGACY_PI_TITLEBAR_EXTENSION_FILE
} from '../../../legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../loft-persisted-names'

export const PI_MANAGED_EXTENSION_MARKER = LOFT_AGENT_CONFIG_NAMES.piManagedExtensionMarker
export const PI_STATUS_EXTENSION_FILE = LOFT_AGENT_CONFIG_NAMES.agentStatusExtensionFile
export const PI_TITLEBAR_EXTENSION_FILE = LOFT_AGENT_CONFIG_NAMES.piTitlebarExtensionFile
export const PI_PREFILL_EXTENSION_FILE = LOFT_AGENT_CONFIG_NAMES.piPrefillExtensionFile

/** 1.7.x's names for the same extensions; Pi loads every file, so a leftover would post twice. */
export const LEGACY_PI_EXTENSION_FILES = [
  LEGACY_AGENT_STATUS_EXTENSION_FILE,
  LEGACY_PI_TITLEBAR_EXTENSION_FILE,
  LEGACY_PI_PREFILL_EXTENSION_FILE
] as const

/** Whether an extension's source carries Agent Loft's marker (1.8.0's or 1.7.x's). */
export function isManagedPiExtensionSource(source: string): boolean {
  return (
    source.includes(PI_MANAGED_EXTENSION_MARKER) ||
    source.includes(LEGACY_PI_MANAGED_EXTENSION_MARKER)
  )
}

export function withManagedPiExtensionMarker(source: string): string {
  return source.includes(PI_MANAGED_EXTENSION_MARKER)
    ? source
    : `// ${PI_MANAGED_EXTENSION_MARKER}\n${source}`
}

/** Removes 1.7.x's copies of the extensions from `extensionsDir`; a user's file of that name stays. */
export function removeLegacyPiExtensions(extensionsDir: string): void {
  for (const name of LEGACY_PI_EXTENSION_FILES) {
    const path = join(extensionsDir, name)
    try {
      if (isManagedPiExtensionSource(readFileSync(path, 'utf8'))) {
        unlinkSync(path)
      }
    } catch {
      // Absent, or unreadable: never ours to delete.
    }
  }
}
