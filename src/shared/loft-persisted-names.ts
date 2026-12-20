// New names (1.8.0) of what Agent Loft keeps on disk; the old ones are in legacy/orca-persisted-names.ts.
// Files in a profile folder (userData, profiles/<id>) and a host's data root since 1.8.0.
// src/main/legacy-migration moves the files from their old names; 1.7.1 chose the first group.
export const PROFILE_FILE_NAMES = {
  profileIndex: 'agent-loft-profile-index.json',
  profileIndexBackup: 'agent-loft-profile-index.json.bak',
  e2eeKeypair: 'agent-loft-e2ee-keypair.json',
  stats: 'agent-loft-stats.json',
  usageReadings: 'agent-loft-usage-readings.json',
  usageWorktreeHistory: 'agent-loft-usage-worktree-history.json',
  claudeUsage: 'agent-loft-claude-usage.json',
  codexUsage: 'agent-loft-codex-usage.json',
  opencodeUsage: 'agent-loft-opencode-usage.json',
  devices: 'agent-loft-devices.json',
  ephemeralVmRuntimes: 'agent-loft-ephemeral-vm-runtimes.json',
  ephemeralVmRuntimesWal: 'agent-loft-ephemeral-vm-runtimes-write-ahead.json',
  secretProtection: 'agent-loft-secret-protection.json',
  worktreeRemovals: 'agent-loft-worktree-removals.json',
  workspaceCleanupRuns: 'agent-loft-workspace-cleanup-runs.json',
  workspaceCleanupProgress: 'agent-loft-workspace-cleanup-progress.json',
  githubCacheDb: 'agent-loft-github-cache.db',
  runtimeMetadata: 'agent-loft-runtime.json',
  // Renamed in 1.8.0.
  runtimeRestarting: 'agent-loft-runtime-restarting.json',
  museUsage: 'agent-loft-muse-usage.json',
  ephemeralVmRuntimeFeatures: 'agent-loft-ephemeral-vm-runtime-features.json',
  workspaceCleanupScan: 'agent-loft-workspace-cleanup-scan.json',
  workspaceSpaceAnalysis: 'agent-loft-workspace-space-analysis.json',
  githubCacheJson: 'agent-loft-github-cache.json',
  googleSetupRuns: 'agent-loft-google-setup-runs.json',
  googleTriggers: 'agent-loft-google-triggers.json',
  hostInstance: 'agent-loft-host-instance.json',
  composioSetupHomes: 'agent-loft-composio-setup-homes.json',
  environments: 'agent-loft-environments.json',
  environmentSidecar: 'agent-loft-environment-sidecar.json',
  wslHostDeployments: 'agent-loft-wsl-host-deployments.json',
  wslHostWake: 'agent-loft-wsl-host-wake.json',
  wslHostsKeptForPeers: 'agent-loft-wsl-hosts-kept-for-peers.json',
  requiredUpdate: 'required-agent-loft-update.json'
} as const

export type ProfileFileName = (typeof PROFILE_FILE_NAMES)[keyof typeof PROFILE_FILE_NAMES]

/** `~/.agent-loft` on the desktop's machine, and `<folder>/.agent-loft` in workspaces. */
export const LOFT_DOT_DIR = '.agent-loft'

/** Entries in `~/.agent-loft` and `~/.agents`. */
export const LOFT_HOME_NAMES = {
  hostSettings: 'host-settings',
  claudeThemeSync: 'claude-theme-sync.json',
  skillDigests: '.agent-loft-skill-digests',
  skillBackups: '.agent-loft-skill-backups',
  /** Infix of a skill folder set aside during a swap: `.<name>.agent-loft-old-<id>`. */
  skillOldMarker: '.agent-loft-old-'
} as const

/** Bookkeeping Agent Loft keeps in Codex homes (managed account homes and ~/.codex). */
export const LOFT_CODEX_HOME_NAMES = {
  configSettingsBaseline: '.agent-loft-config-settings-baseline.json',
  historyCleanupStamp: '.agent-loft-history-cleanup-stamp.json',
  historyCleanup: '.agent-loft-history-cleanup.json',
  historyCopiesKeptAdded: '.agent-loft-history-copies-kept.added.jsonl',
  historyCopiesKept: '.agent-loft-history-copies-kept.json',
  historyCopiesOversized: '.agent-loft-history-copies-oversized.json',
  historyCopiesQuiet: '.agent-loft-history-copies-quiet',
  historySettledConflicts: '.agent-loft-history-settled-conflicts.json',
  hookTrustProvenance: '.agent-loft-hook-trust-provenance.json',
  unsharePending: '.agent-loft-unshare-pending',
  /** `<folder>.agent-loft-profile-merge`: where a folder waits while it merges into a shared one. */
  profileMergeSuffix: '.agent-loft-profile-merge',
  copiesTrash: '.agent-loft-copies-trash.agent-loft-profile-merge'
} as const

/** Hidden files Agent Loft leaves next to what it manages (overlays, temp folders, git dirs). */
export const LOFT_HIDDEN_FILE_NAMES = {
  opencodeOverlayManifest: '.agent-loft-opencode-overlay-manifest.json',
  tempOwner: '.agent-loft-owner.json',
  worktreePrep: '.agent-loft-prep.json',
  taskFolder: '.agent-loft-task-folder.json',
  packedRefsOwner: 'packed-refs.agent-loft-owner'
} as const

/** Windows pipe names of processes Agent Loft starts. */
export const LOFT_PIPE_NAMES = {
  terminalHostPrefix: '\\\\?\\pipe\\loft-terminal-host-v',
  runtimeRpcPrefix: '\\\\.\\pipe\\loft-',
  agentPrefix: '\\\\.\\pipe\\loft-agent-'
} as const
