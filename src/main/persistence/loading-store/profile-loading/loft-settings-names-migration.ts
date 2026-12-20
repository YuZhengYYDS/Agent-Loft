import {
  LEGACY_FEATURE_TIP_CLI,
  LEGACY_SETTINGS_KEYS,
  LEGACY_SHORTCUT_POLICY_FIRST
} from '../../../../shared/legacy/orca-persisted-names'
import { FEATURE_TIP_CLI } from '../../../../shared/feature-education/feature-tips'
import { LOFT_SHORTCUT_POLICY_FIRST } from '../../../../shared/keybindings/types'
import {
  hasLegacyPartitionName,
  renamePartitionsInJson
} from '../../../../shared/browser/loft-partition-names'
import { currentWorktreeMetaNames } from '../../../../shared/worktree/loft-worktree-meta-names'

const [LEGACY_TRUSTED_HOOKS, LEGACY_DELETE_CHATS, LEGACY_HISTORY_NOTICE] = LEGACY_SETTINGS_KEYS

type Json = Record<string, unknown>

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Moves `legacy` to `current` in place; an existing new key wins. Returns whether it changed. */
function moveKey(record: Json, legacy: string, current: string): boolean {
  if (!Object.hasOwn(record, legacy)) {
    return false
  }
  if (!Object.hasOwn(record, current)) {
    record[current] = record[legacy]
  }
  delete record[legacy]
  return true
}

function migrateMetaMap(map: unknown): boolean {
  if (!isRecord(map)) {
    return false
  }
  let changed = false
  for (const [key, meta] of Object.entries(map)) {
    const next = currentWorktreeMetaNames(meta)
    if (next !== meta) {
      map[key] = next
      changed = true
    }
  }
  return changed
}

/**
 * Renames the settings, worktree-metadata and browser partition keys and values Agent Loft <=1.7.x saved under the old
 * product name. Runs on the raw saved profile before any normalizer reads it, so a restored backup
 * or another host's copy migrates too; `markNeedsSave` writes the new names back.
 */
export function applyLoftSettingsNames(state: unknown, markNeedsSave: () => void): void {
  if (!isRecord(state)) {
    return
  }
  let changed = false
  const settings = state.settings
  if (isRecord(settings)) {
    changed = moveKey(settings, LEGACY_DELETE_CHATS, 'deleteLoftChatsWithWorkspace') || changed
    changed = moveKey(settings, LEGACY_HISTORY_NOTICE, 'loftChatHistoryNoticeEligible') || changed
    if (settings.terminalShortcutPolicy === LEGACY_SHORTCUT_POLICY_FIRST) {
      settings.terminalShortcutPolicy = LOFT_SHORTCUT_POLICY_FIRST
      changed = true
    }
  }
  const ui = state.ui
  if (isRecord(ui)) {
    changed = moveKey(ui, LEGACY_TRUSTED_HOOKS, 'trustedLoftHooks') || changed
    if (
      Array.isArray(ui.featureTipsSeenIds) &&
      ui.featureTipsSeenIds.includes(LEGACY_FEATURE_TIP_CLI)
    ) {
      ui.featureTipsSeenIds = [
        ...new Set(
          ui.featureTipsSeenIds.map((id: unknown) =>
            id === LEGACY_FEATURE_TIP_CLI ? FEATURE_TIP_CLI : id
          )
        )
      ]
      changed = true
    }
  }
  changed = migrateMetaMap(state.worktreeMeta) || changed
  changed = migrateMetaMap(state.worktreeMetaByIdentity) || changed
  // Saved browser tabs and workspace sessions name 1.7.x partitions; their folders moved at startup.
  for (const [key, value] of Object.entries(state)) {
    if (hasLegacyPartitionName(value)) {
      state[key] = renamePartitionsInJson(value)
      changed = true
    }
  }
  if (changed) {
    markNeedsSave()
  }
}
