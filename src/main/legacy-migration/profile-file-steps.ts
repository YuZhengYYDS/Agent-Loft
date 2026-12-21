import { lstatSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import {
  LEGACY_CLAUDE_USAGE_FILE,
  LEGACY_CODEX_HOOKS_BACKUP_FILE,
  LEGACY_CODEX_USAGE_FILE,
  LEGACY_COMPOSIO_SETUP_HOMES_FILE,
  LEGACY_DAEMON_HELD_FENCE_TOKENS_FILE,
  LEGACY_LOFTD_MIGRATION_BLOBS_DIR,
  LEGACY_LOFTD_MIGRATION_CUTOVERS_DIR,
  LEGACY_LOFTD_MIGRATION_STAGING_DIR,
  LEGACY_DEVICES_FILE,
  LEGACY_E2EE_KEYPAIR_FILE,
  LEGACY_ENVIRONMENT_SIDECAR_FILE,
  LEGACY_ENVIRONMENTS_FILE,
  LEGACY_EPHEMERAL_VM_RUNTIME_FEATURES_FILE,
  LEGACY_EPHEMERAL_VM_RUNTIMES_FILE,
  LEGACY_EPHEMERAL_VM_RUNTIMES_WAL_FILE,
  LEGACY_GITHUB_CACHE_DB_FILE,
  LEGACY_GITHUB_CACHE_JSON_FILE,
  LEGACY_GOOGLE_SETUP_RUNS_FILE,
  LEGACY_GOOGLE_TRIGGERS_FILE,
  LEGACY_HOST_INSTANCE_FILE,
  LEGACY_MUSE_USAGE_FILE,
  LEGACY_OPENCODE_USAGE_FILE,
  LEGACY_PROFILE_INDEX_BACKUP_FILE,
  LEGACY_PROFILE_INDEX_FILE,
  LEGACY_REQUIRED_UPDATE_FILE,
  LEGACY_RUNTIME_METADATA_FILE_NAME,
  LEGACY_RUNTIME_RESTARTING_FILE,
  LEGACY_SECRET_PROTECTION_FILE,
  LEGACY_STATS_FILE,
  LEGACY_USAGE_READINGS_FILE,
  LEGACY_USAGE_WORKTREE_HISTORY_FILE,
  LEGACY_WORKSPACE_CLEANUP_PROGRESS_FILE,
  LEGACY_WORKSPACE_CLEANUP_RUNS_FILE,
  LEGACY_WORKSPACE_CLEANUP_SCAN_FILE,
  LEGACY_WORKSPACE_SPACE_ANALYSIS_FILE,
  LEGACY_WORKTREE_REMOVALS_FILE,
  LEGACY_WSL_HOST_DEPLOYMENTS_FILE,
  LEGACY_WSL_HOST_WAKE_FILE,
  LEGACY_WSL_HOSTS_KEPT_FOR_PEERS_FILE,
  LEGACY_WSL_MOVE_CUTOVERS_DIR,
  LEGACY_WSL_MOVE_OWED_ABORTS_DIR
} from '../../shared/legacy/orca-persisted-names'
import { findLiveLegacyHolder, type LegacyHolderHooks } from './legacy-holders'
import {
  moveLegacyDatabase,
  moveLegacyPath,
  type MoveOptions,
  type MoveOutcome
} from './legacy-moves'
import type { MigrationStep, MigrationStepContext, MigrationStepResult } from './migration-runner'
import { moveCodexHomeBookkeeping, profileCodexHomes } from './codex-home-steps'
import {
  LOFT_AGENT_CONFIG_NAMES,
  LOFTD_MIGRATION_STAGING_DIR,
  PROFILE_FILE_NAMES,
  type ProfileFileName
} from '../../shared/loft-persisted-names'
import type { WorkspaceMoveHooks } from './workspace-move-step'
import { rekeyPluginMarketplaceSources } from '../plugins/catalog/plugin-marketplace-source-rekey'

export type ProfileMigrationContext = MigrationStepContext & {
  holders?: LegacyHolderHooks
  /** Set for the desktop app only: it owns the user's workspace folders (`workspace-move-step.ts`). */
  workspaceHomeDir?: string | null
  workspaceMoveHooks?: WorkspaceMoveHooks
}

/** 1.7.1 copied these to their new names and kept the old copy for a rollback. */
export const COPIED_BY_1_7_1: readonly (readonly [string, ProfileFileName])[] = [
  [LEGACY_PROFILE_INDEX_FILE, PROFILE_FILE_NAMES.profileIndex],
  [LEGACY_PROFILE_INDEX_BACKUP_FILE, PROFILE_FILE_NAMES.profileIndexBackup],
  [LEGACY_E2EE_KEYPAIR_FILE, PROFILE_FILE_NAMES.e2eeKeypair],
  [LEGACY_STATS_FILE, PROFILE_FILE_NAMES.stats],
  [LEGACY_USAGE_READINGS_FILE, PROFILE_FILE_NAMES.usageReadings],
  [LEGACY_USAGE_WORKTREE_HISTORY_FILE, PROFILE_FILE_NAMES.usageWorktreeHistory],
  [LEGACY_CLAUDE_USAGE_FILE, PROFILE_FILE_NAMES.claudeUsage],
  [LEGACY_CODEX_USAGE_FILE, PROFILE_FILE_NAMES.codexUsage],
  [LEGACY_OPENCODE_USAGE_FILE, PROFILE_FILE_NAMES.opencodeUsage],
  [LEGACY_DEVICES_FILE, PROFILE_FILE_NAMES.devices],
  [LEGACY_EPHEMERAL_VM_RUNTIMES_FILE, PROFILE_FILE_NAMES.ephemeralVmRuntimes],
  [LEGACY_EPHEMERAL_VM_RUNTIMES_WAL_FILE, PROFILE_FILE_NAMES.ephemeralVmRuntimesWal],
  [LEGACY_SECRET_PROTECTION_FILE, PROFILE_FILE_NAMES.secretProtection],
  [LEGACY_WORKTREE_REMOVALS_FILE, PROFILE_FILE_NAMES.worktreeRemovals],
  [LEGACY_WORKSPACE_CLEANUP_RUNS_FILE, PROFILE_FILE_NAMES.workspaceCleanupRuns],
  [LEGACY_WORKSPACE_CLEANUP_PROGRESS_FILE, PROFILE_FILE_NAMES.workspaceCleanupProgress],
  [LEGACY_GITHUB_CACHE_DB_FILE, PROFILE_FILE_NAMES.githubCacheDb]
]

/** Files that kept their old name until 1.8.0. 1.7.1 already moved the runtime metadata. */
export const RENAMED_IN_1_8_0: readonly (readonly [string, ProfileFileName])[] = [
  [LEGACY_RUNTIME_METADATA_FILE_NAME, PROFILE_FILE_NAMES.runtimeMetadata],
  [LEGACY_RUNTIME_RESTARTING_FILE, PROFILE_FILE_NAMES.runtimeRestarting],
  [LEGACY_MUSE_USAGE_FILE, PROFILE_FILE_NAMES.museUsage],
  [LEGACY_EPHEMERAL_VM_RUNTIME_FEATURES_FILE, PROFILE_FILE_NAMES.ephemeralVmRuntimeFeatures],
  [LEGACY_WORKSPACE_CLEANUP_SCAN_FILE, PROFILE_FILE_NAMES.workspaceCleanupScan],
  [LEGACY_WORKSPACE_SPACE_ANALYSIS_FILE, PROFILE_FILE_NAMES.workspaceSpaceAnalysis],
  [LEGACY_GITHUB_CACHE_JSON_FILE, PROFILE_FILE_NAMES.githubCacheJson],
  [LEGACY_GOOGLE_SETUP_RUNS_FILE, PROFILE_FILE_NAMES.googleSetupRuns],
  [LEGACY_GOOGLE_TRIGGERS_FILE, PROFILE_FILE_NAMES.googleTriggers],
  [LEGACY_HOST_INSTANCE_FILE, PROFILE_FILE_NAMES.hostInstance],
  [LEGACY_COMPOSIO_SETUP_HOMES_FILE, PROFILE_FILE_NAMES.composioSetupHomes],
  [LEGACY_ENVIRONMENTS_FILE, PROFILE_FILE_NAMES.environments],
  [LEGACY_ENVIRONMENT_SIDECAR_FILE, PROFILE_FILE_NAMES.environmentSidecar],
  [LEGACY_WSL_HOST_DEPLOYMENTS_FILE, PROFILE_FILE_NAMES.wslHostDeployments],
  [LEGACY_WSL_HOST_WAKE_FILE, PROFILE_FILE_NAMES.wslHostWake],
  [LEGACY_WSL_HOSTS_KEPT_FOR_PEERS_FILE, PROFILE_FILE_NAMES.wslHostsKeptForPeers],
  [LEGACY_REQUIRED_UPDATE_FILE, PROFILE_FILE_NAMES.requiredUpdate],
  [LEGACY_DAEMON_HELD_FENCE_TOKENS_FILE, PROFILE_FILE_NAMES.heldFenceTokens],
  [LEGACY_LOFTD_MIGRATION_BLOBS_DIR, PROFILE_FILE_NAMES.loftdMigrationBlobs],
  [LEGACY_LOFTD_MIGRATION_CUTOVERS_DIR, PROFILE_FILE_NAMES.loftdMigrationCutovers],
  [LEGACY_WSL_MOVE_CUTOVERS_DIR, PROFILE_FILE_NAMES.wslMoveCutovers],
  [LEGACY_WSL_MOVE_OWED_ABORTS_DIR, PROFILE_FILE_NAMES.wslMoveOwedAborts]
]

/** Moved inside a folder above once that folder has its new name. */
const NESTED_RENAMED_IN_1_8_0: readonly (readonly [string, string])[] = [
  [
    join(PROFILE_FILE_NAMES.loftdMigrationBlobs, LEGACY_LOFTD_MIGRATION_STAGING_DIR),
    join(PROFILE_FILE_NAMES.loftdMigrationBlobs, LOFTD_MIGRATION_STAGING_DIR)
  ]
]

/** 1.7.1 wrote this beside the copies; nothing reads it after 1.8.0. */
const COPY_MARKER_1_7_1 = '.agent-loft-1.7.1-names-copied'
/** A 1.7.1 copy a crash left staged: `<new name>.copying-<pid>-<uuid>`. */
const STAGED_COPY = /\.copying-\d+-[0-9a-f-]{36}$/u

/** The profile root and every `profiles/<id>` folder: each file stays in its folder. */
export function profileDataFolders(root: string): string[] {
  const folders = [root]
  let profiles: string[] = []
  try {
    profiles = readdirSync(join(root, 'profiles'))
  } catch {
    return folders
  }
  for (const profile of profiles) {
    const dir = join(root, 'profiles', profile)
    try {
      if (lstatSync(dir).isDirectory()) {
        folders.push(dir)
      }
    } catch {}
  }
  return folders
}

function moveOne(dir: string, legacy: string, current: string, options: MoveOptions): MoveOutcome {
  const from = join(dir, legacy)
  const to = join(dir, current)
  return legacy.endsWith('.db')
    ? moveLegacyDatabase(from, to, options)
    : moveLegacyPath(from, to, options)
}

export function legacyHolderDeferral(context: ProfileMigrationContext): MigrationStepResult | null {
  const holder = findLiveLegacyHolder(context.root, context.holders)
  return holder
    ? {
        status: 'deferred',
        reason: `Agent Loft 1.7.x (pid ${holder.pid}, ${holder.lock}) still uses this profile`
      }
    : null
}

function moveProfileFiles(context: ProfileMigrationContext): MigrationStepResult {
  const deferral = legacyHolderDeferral(context)
  if (deferral) {
    return deferral
  }
  const failures: unknown[] = []
  for (const dir of profileDataFolders(context.root)) {
    const moves = [
      ...COPIED_BY_1_7_1.map((pair) => [...pair, 'drop-old-if-new-valid'] as const),
      ...[...RENAMED_IN_1_8_0, ...NESTED_RENAMED_IN_1_8_0].map(
        (pair) => [...pair, 'keep-unless-identical'] as const
      )
    ]
    for (const [legacy, current, whenBothPresent] of moves) {
      try {
        moveOne(dir, legacy, current, { log: context.log, whenBothPresent })
      } catch (error) {
        failures.push(error)
        context.log(`could not move ${join(dir, legacy)}: ${String(error)}`)
      }
    }
    try {
      for (const entry of readdirSync(dir)) {
        if (entry === COPY_MARKER_1_7_1 || STAGED_COPY.test(entry)) {
          rmSync(join(dir, entry), { recursive: true, force: true })
        }
      }
    } catch {}
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} profile files were not moved`)
  }
  return { status: 'done' }
}

export const PROFILE_STEPS: readonly MigrationStep<ProfileMigrationContext>[] = [
  { id: '1.8.0/profile-files', run: moveProfileFiles },
  {
    id: '1.8.0/codex-home-files',
    run: (context) =>
      legacyHolderDeferral(context) ?? moveCodexHomeBookkeeping(profileCodexHomes(context.root))
  },
  {
    id: '1.8.0/codex-hooks-backup',
    run: (context) => legacyHolderDeferral(context) ?? moveCodexHooksBackup(context)
  },
  {
    id: '1.8.0/plugin-marketplace-ids',
    run: (context) => {
      const deferral = legacyHolderDeferral(context)
      if (deferral) {
        return deferral
      }
      const rekeyed = rekeyPluginMarketplaceSources(context.root)
      if (rekeyed.length > 0) {
        context.log(`re-keyed ${rekeyed.length} plugin catalog source(s)`)
      }
      return { status: 'done' }
    }
  }
]

/** The user's `~/.codex/hooks.json` from before Agent Loft first edited it (`codex-real-home-hooks`). */
function moveCodexHooksBackup(context: ProfileMigrationContext): MigrationStepResult {
  const dir = join(context.root, 'codex-real-home-hooks')
  moveLegacyPath(
    join(dir, LEGACY_CODEX_HOOKS_BACKUP_FILE),
    join(dir, LOFT_AGENT_CONFIG_NAMES.codexHooksBackupFile),
    { log: context.log }
  )
  return { status: 'done' }
}
