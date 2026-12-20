import {
  LEGACY_CODEX_COPIES_TRASH_DIR,
  LEGACY_CODEX_UNSHARE_PENDING_FILE,
  LEGACY_CONFIG_SETTINGS_BASELINE_FILE,
  LEGACY_DOT_DIR,
  LEGACY_HISTORY_CLEANUP_FILE,
  LEGACY_HISTORY_CLEANUP_STAMP_FILE,
  LEGACY_HISTORY_COPIES_KEPT_ADDED_FILE,
  LEGACY_HISTORY_COPIES_KEPT_FILE,
  LEGACY_HISTORY_COPIES_OVERSIZED_FILE,
  LEGACY_HISTORY_COPIES_QUIET_FILE,
  LEGACY_HISTORY_SETTLED_CONFLICTS_FILE,
  LEGACY_HOOK_TRUST_PROVENANCE_FILE,
  LEGACY_PROFILE_MERGE_SUFFIX
} from '../../shared/legacy/orca-persisted-names'
import { readdirSync } from 'node:fs'
import { adoptLegacyFile } from './legacy-moves'
import { LOFT_CODEX_HOME_NAMES as NAMES, LOFT_DOT_DIR } from '../../shared/loft-persisted-names'

// Recognisers for what Agent Loft keeps in Codex and Claude homes. Homes the startup step has not
// reached yet (WSL homes, a home on a removable disk) still hold the 1.7.x names, so every check
// that decides what to keep, skip or delete accepts both.

/** Files moved by name in each home; the new name first. */
export const CODEX_HOME_FILE_RENAMES: readonly (readonly [legacy: string, current: string])[] = [
  [LEGACY_CONFIG_SETTINGS_BASELINE_FILE, NAMES.configSettingsBaseline],
  [LEGACY_HISTORY_CLEANUP_STAMP_FILE, NAMES.historyCleanupStamp],
  [LEGACY_HISTORY_CLEANUP_FILE, NAMES.historyCleanup],
  [LEGACY_HISTORY_COPIES_KEPT_ADDED_FILE, NAMES.historyCopiesKeptAdded],
  [LEGACY_HISTORY_COPIES_KEPT_FILE, NAMES.historyCopiesKept],
  [LEGACY_HISTORY_COPIES_OVERSIZED_FILE, NAMES.historyCopiesOversized],
  [LEGACY_HISTORY_COPIES_QUIET_FILE, NAMES.historyCopiesQuiet],
  [LEGACY_HISTORY_SETTLED_CONFLICTS_FILE, NAMES.historySettledConflicts],
  [LEGACY_HOOK_TRUST_PROVENANCE_FILE, NAMES.hookTrustProvenance],
  [LEGACY_CODEX_UNSHARE_PENDING_FILE, NAMES.unsharePending],
  [LEGACY_CODEX_COPIES_TRASH_DIR, NAMES.copiesTrash]
]

export const PROFILE_MERGE_SUFFIXES = [
  NAMES.profileMergeSuffix,
  LEGACY_PROFILE_MERGE_SUFFIX
] as const

/** Regex source matching either merge suffix at the end of a name. */
export const PROFILE_MERGE_SUFFIX_PATTERN = `(?:${PROFILE_MERGE_SUFFIXES.map((suffix) =>
  suffix.replaceAll('.', '\\.')
).join('|')})`

export function hasProfileMergeSuffix(name: string): boolean {
  return PROFILE_MERGE_SUFFIXES.some((suffix) => name.endsWith(suffix))
}

/** `name` with the new merge suffix when it ends with the old one; otherwise null. */
export function currentProfileMergeName(name: string): string | null {
  return name.endsWith(LEGACY_PROFILE_MERGE_SUFFIX)
    ? `${name.slice(0, -LEGACY_PROFILE_MERGE_SUFFIX.length)}${NAMES.profileMergeSuffix}`
    : null
}

export const HISTORY_CLEANUP_MANIFEST_NAMES = [
  NAMES.historyCleanup,
  LEGACY_HISTORY_CLEANUP_FILE
] as const
export const UNSHARE_PENDING_NAMES = [
  NAMES.unsharePending,
  LEGACY_CODEX_UNSHARE_PENDING_FILE
] as const
export const COPIES_TRASH_NAMES = [NAMES.copiesTrash, LEGACY_CODEX_COPIES_TRASH_DIR] as const

/** Bookkeeping entries start with one of these; history sharing never links them. */
export const BOOKKEEPING_NAME_PREFIXES = [LOFT_DOT_DIR, LEGACY_DOT_DIR] as const

const adoptedHomes = new Set<string>()

/**
 * Moves this home's bookkeeping to the 1.8.0 names once per process; readers call it first so a
 * home the startup step did not reach (a WSL home, a home on another disk) is moved on first use.
 */
export function adoptCodexHomeBookkeeping(home: string): void {
  if (adoptedHomes.has(home)) {
    return
  }
  adoptedHomes.add(home)
  for (const [legacy, current] of CODEX_HOME_FILE_RENAMES) {
    adoptLegacyFile(home, legacy, current)
  }
  let entries: string[]
  try {
    entries = readdirSync(home)
  } catch {
    return
  }
  const renamed = new Set(CODEX_HOME_FILE_RENAMES.map(([legacy]) => legacy))
  for (const entry of entries) {
    const current = renamed.has(entry) ? null : currentProfileMergeName(entry)
    if (current) {
      adoptLegacyFile(home, entry, current)
    }
  }
}
