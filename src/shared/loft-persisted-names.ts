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

/** The product name where 1.8.0 writes it into other programs (Claude Code theme, KWallet, OAuth, git). */
export const LOFT_PRODUCT_NAME = 'Agent Loft'
/** `%LOCALAPPDATA%\Agent Loft` on Windows: install.lock and relocated daemon hosts (config/nsis). */
export const LOFT_WINDOWS_LOCAL_APP_DATA_FOLDER = 'Agent Loft'
/** Author and committer email of chat checkpoint commits. */
export const LOFT_CHECKPOINT_AUTHOR_EMAIL = 'agent-loft@users.noreply.github.com'

/** `~/.agent-loft/agent-hooks`: hook scripts every agent's hook command runs. */
export const LOFT_AGENT_HOOKS_FOLDER = 'agent-hooks'
/** `${home}${LOFT_AGENT_HOOKS_DIR}<script>` on remote hosts. */
export const LOFT_AGENT_HOOKS_DIR = `/${LOFT_DOT_DIR}/${LOFT_AGENT_HOOKS_FOLDER}/`
/** `/var/tmp/agent-loft-managed-hooks-<uid>`: the managed-hook install lock's host token. */
export const LOFT_MANAGED_HOOKS_TMP_PREFIX = 'agent-loft-managed-hooks-'
/** `~/.agent-loft/managed-hook-install.lock`. */
export const LOFT_MANAGED_HOOK_INSTALL_LOCK = 'managed-hook-install.lock'

/** Hook files, plugins, block markers and ids Agent Loft writes into other programs' folders. */
export const LOFT_AGENT_CONFIG_NAMES = {
  copilotHookFile: 'agent-loft.json',
  grokHookFile: 'agent-loft-status.json',
  grokSymlinkCleanupSuffix: '.agent-loft-cleaned-symlink',
  kiroHookFile: 'agent-loft-agent-status.json',
  agentStatusExtensionFile: 'agent-loft-agent-status.ts',
  piTitlebarExtensionFile: 'agent-loft-titlebar-spinner.ts',
  piPrefillExtensionFile: 'agent-loft-prefill.ts',
  piManagedExtensionMarker: '@agent-loft-managed-pi-extension',
  piMcpServersExtensionFile: 'agent-loft-mcp-servers.ts',
  opencodeStatusPlugin: 'agent-loft-opencode-status.js',
  opencode2StatusPlugin: 'agent-loft-opencode2-status.js',
  mimocodeStatusPlugin: 'agent-loft-mimocode-status.js',
  codexHooksBackupFile: 'hooks.json.pre-agent-loft',
  claudeHookPlugin: 'agent-loft-status-hooks',
  claudeAgentViewFile: 'agent-loft-agent-view.json',
  claudeManagedFile: 'agent-loft-managed.json',
  /** `<claude config>/themes/agent-loft.json`, selected as `custom:agent-loft`. */
  claudeThemeFile: 'agent-loft.json',
  hermesVisualsSectionId: 'loft.inline-visuals',
  /** Antigravity hooks.json key holding Agent Loft's hooks, beside the user's own entries. */
  antigravityHookBundle: 'agent-loft-status',
  /** Claude Code command the agent-view mod registers and keybindings.json binds. */
  claudeAgentViewCommand: 'agent-loft-agent-view',
  managedPluginMarker: 'Managed by Agent Loft. Do not edit; changes may be overwritten.',
  dshBlockStart: '# >>> agent-loft-managed-dsh-hooks (managed by Agent Loft; do not edit) >>>',
  dshBlockEnd: '# <<< agent-loft-managed-dsh-hooks <<<',
  dshRowId: 'agent-loft-agent-hooks',
  kimiBlockStart: '# >>> agent-loft-managed-kimi-hooks (managed by Agent Loft; do not edit) >>>',
  kimiBlockEnd: '# <<< agent-loft-managed-kimi-hooks <<<',
  mcpBlockStart: '# BEGIN AGENT LOFT MCP SERVERS',
  mcpBlockEnd: '# END AGENT LOFT MCP SERVERS'
} as const
/** `name` of each hook entry in Kiro hook lists: `agent-loft-agent-status-<trigger>`. */
export const LOFT_KIRO_HOOK_NAME_PREFIX = 'agent-loft-agent-status-'

/** Values Agent Loft stores in profile files and settings since 1.8.0; 1.8.0 still reads the old ones. */
export const LOFT_STORED_VALUES = {
  ephemeralVmCheckoutMode: 'loft-worktree',
  ephemeralVmConnectionType: 'loft-server',
  externalConversationTurn: 'loft',
  linearMode: 'in-loft'
} as const

/** Server data-root files; 1.7.x names are adopted on first read. */
export const LOFT_SERVER_FILE_NAMES = {
  secretStorePrefix: 'agent-loft-secret-store-'
} as const

/** Daemon units and the shared terminal ledger; created from the next daemon protocol on. */
export const LOFT_DAEMON_NAMES = {
  daemonScopeUnitPrefix: 'loftd-daemon-',
  terminalHostScopeUnitPrefix: 'loftd-terminal-host-',
  terminalSlicePrefix: 'loftd_ptys_',
  shortLedgerDirPrefix: '/tmp/.loftd-',
  hostTerminalLedgerDir: 'loftd-host-terminals'
} as const

/** The managed server's install root on remote and WSL hosts and the names in it. 1.8.0 installs
 *  here; 1.7.x installed under LEGACY_REMOTE_DIR, which a 1.8.0 desktop reads only to take a host over. */
export const LOFT_HOST_INSTALL_NAMES = {
  remoteDir: '.agent-loft-remote',
  slotPrefix: 'loftd',
  activationRecord: 'loftd-active.json',
  machineClaim: 'loftd-machine.json',
  machineClaimArbiter: 'loftd-machine.arbiter',
  stateSnapshots: 'loftd-state-snapshots',
  activationTransactionDir: '.loftd-activation-transaction',
  fenceOwner: '.loftd-fence-owner',
  pendingActivation: 'loftd-pending-activation.json',
  updateNotice: 'loftd-update-notice.json'
} as const
