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
  requiredUpdate: 'required-agent-loft-update.json',
  heldFenceTokens: 'loftd-held-fence-tokens.json',
  loftdMigrationBlobs: 'loftd-migration-blobs',
  loftdMigrationCutovers: 'loftd-migration-cutovers',
  wslMoveCutovers: 'loftd-migration-cutovers-wsl',
  wslMoveOwedAborts: 'loftd-migration-wsl-owed-aborts'
} as const

/** Inside `PROFILE_FILE_NAMES.loftdMigrationBlobs`: blobs received for a move not yet installed. */
export const LOFTD_MIGRATION_STAGING_DIR = '.loftd-migration-staging'

export type ProfileFileName = (typeof PROFILE_FILE_NAMES)[keyof typeof PROFILE_FILE_NAMES]

/** `~/.agent-loft` on the desktop's machine, and `<folder>/.agent-loft` in workspaces. */
export const LOFT_DOT_DIR = '.agent-loft'

/** A host server's data root on a shared home: `~/.agent-loft-<machine key prefix>`. */
export const LOFT_MACHINE_DIR_PREFIX = '.agent-loft-'
export const LOFT_MACHINE_DIR_PATTERN = /^\.agent-loft-[a-f0-9]{8}$/u

/** The relays' folder in a WSL guest home. */
export const LOFT_WSL_DOT_DIR = '.agent-loft-wsl'
export const LOFT_WSL_HOOK_RELAY_DIR = `${LOFT_WSL_DOT_DIR}/hook-relay`
export const LOFT_WSL_BROWSER_NETWORK_RELAY_DIR = `${LOFT_WSL_DOT_DIR}/browser-network`

/** Agent Loft's data in a WSL guest home: Codex and Claude account homes, the CLI bridge. */
export const LOFT_WSL_DATA_DIR = '.local/share/agent-loft'
export const LOFT_WSL_CODEX_ACCOUNTS_MARKER = `/${LOFT_WSL_DATA_DIR}/codex-accounts/`

/** Where a host keeps what it could not merge from a 1.7.x folder, inside the folder that replaced it. */
export const LOFT_MOVED_FROM_LEGACY_DIR = 'moved-from-1.7'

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
/** Chat checkpoint refs, the commit subject and trailer written into users' repositories, review refs' parent. */
export const LOFT_CHECKPOINT_REFS_PREFIX = 'refs/loft/checkpoints'
export const LOFT_CHECKPOINT_MESSAGE_PREFIX = 'loft checkpoint ref='
export const LOFT_CHECKPOINT_LFS_FILTERS_TRAILER = 'Loft-Checkpoint-Lfs-Filters: '
export const LOFT_REVIEW_REFS_ROOT = 'refs/loft'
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
  mcpBlockEnd: '# END AGENT LOFT MCP SERVERS',
  mcpAgentFileHeldInfix: '.agent-loft-held-'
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
  terminalPtyScopeUnitPrefix: 'loftd_pty_',
  providerScopeUnitPrefix: 'loftd_provider_',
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

/** Replaces a 1.7.x install's activation record once 1.8.0 took the host over; 1.7.x reads it as an
 *  unknown schemaVersion and refuses before it uploads. */
export const LOFT_RETIRED_LEGACY_RECORD_MARK = `moved to ~/${LOFT_HOST_INSTALL_NAMES.remoteDir} by Agent Loft 1.8.0; update this computer to 1.8.0`

/** Host lifecycle records and lines a 1.8.0 slot writes; readers also accept the 1.7.x names. */
export const LOFT_LOFTD_LIFECYCLE_NAMES = {
  stopCompletion: 'loftd_managed_stop_completion',
  stopRetirement: 'loftd_managed_stop_retirement',
  stopCompleted: 'loftd_managed_stop_completed',
  stopDecision: 'loftd_managed_stop_decision',
  stopCancellation: 'loftd_managed_stop_cancellation',
  idleStop: 'loftd_idle_stop',
  lockRole: 'loftd',
  profileStateReady: 'loft_profile_state_ready'
} as const

/** Where administrators deploy the managed policy (macOS uses the bundle id's Managed Preferences). */
export const LOFT_WINDOWS_MANAGED_POLICY_REG_KEY = 'HKLM\\SOFTWARE\\Policies\\AgentLoft'
export const LOFT_LINUX_MANAGED_POLICY_PATH = '/etc/agent-loft/managed-policy.json'

export const LOFT_JOURNAL_SESSION_MARKER = '#loft-journal:'
export const LOFT_PASTE_FILE_PREFIX = 'loft-paste-'
export const LOFT_SSH_TRANSCRIPT_PATH_PREFIX = 'loft-ssh-transcript:'

export const LOFT_CONTEXT_BLOCK_NAME = 'loft'
export const LOFT_CLINE_RULE_FILE = 'agent-loft.md'
export const LOFT_CURSOR_RULE_PREFIX = 'agent-loft-standing-instructions'
