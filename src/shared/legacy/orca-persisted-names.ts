/* eslint-disable max-lines -- Why: the rename script and its review read one frozen file. */
// FROZEN. Names Agent Loft <=1.7.x wrote to disk, other programs' configs, browser storage, databases
// and key derivations. The 1.8.0 rename (config/scripts/rename/orca-to-loft.mjs) skips this file and
// every string that contains one of these values; the 1.8.0 migrations read the old names from here.
// Never change a value. Add a name when you find another persisted one. Export names must not contain
// the old product name (the rename would change their uses but not this file).

// --- 1. Files in the profile folder (userData, profiles/<id>) and on hosts --------------------------
export const LEGACY_DATA_FILE = 'orca-data.json'
export const LEGACY_PROFILE_INDEX_FILE = 'orca-profile-index.json'
export const LEGACY_PROFILE_INDEX_BACKUP_FILE = 'orca-profile-index.json.bak'
export const LEGACY_E2EE_KEYPAIR_FILE = 'orca-e2ee-keypair.json'
export const LEGACY_STATS_FILE = 'orca-stats.json'
export const LEGACY_USAGE_READINGS_FILE = 'orca-usage-readings.json'
export const LEGACY_USAGE_WORKTREE_HISTORY_FILE = 'orca-usage-worktree-history.json'
export const LEGACY_CLAUDE_USAGE_FILE = 'orca-claude-usage.json'
export const LEGACY_CODEX_USAGE_FILE = 'orca-codex-usage.json'
export const LEGACY_OPENCODE_USAGE_FILE = 'orca-opencode-usage.json'
export const LEGACY_MUSE_USAGE_FILE = 'orca-muse-usage.json'
export const LEGACY_DEVICES_FILE = 'orca-devices.json'
export const LEGACY_EPHEMERAL_VM_RUNTIMES_FILE = 'orca-ephemeral-vm-runtimes.json'
export const LEGACY_EPHEMERAL_VM_RUNTIMES_WAL_FILE = 'orca-ephemeral-vm-runtimes-write-ahead.json'
export const LEGACY_EPHEMERAL_VM_RUNTIME_FEATURES_FILE = 'orca-ephemeral-vm-runtime-features.json'
export const LEGACY_SECRET_PROTECTION_FILE = 'orca-secret-protection.json'
export const LEGACY_WORKTREE_REMOVALS_FILE = 'orca-worktree-removals.json'
export const LEGACY_WORKSPACE_CLEANUP_RUNS_FILE = 'orca-workspace-cleanup-runs.json'
export const LEGACY_WORKSPACE_CLEANUP_PROGRESS_FILE = 'orca-workspace-cleanup-progress.json'
export const LEGACY_WORKSPACE_CLEANUP_SCAN_FILE = 'orca-workspace-cleanup-scan.json'
export const LEGACY_WORKSPACE_SPACE_ANALYSIS_FILE = 'orca-workspace-space-analysis.json'
export const LEGACY_GITHUB_CACHE_DB_FILE = 'orca-github-cache.db'
export const LEGACY_GITHUB_CACHE_JSON_FILE = 'orca-github-cache.json'
export const LEGACY_GOOGLE_SETUP_RUNS_FILE = 'orca-google-setup-runs.json'
export const LEGACY_GOOGLE_TRIGGERS_FILE = 'orca-google-triggers.json'
export const LEGACY_HOST_INSTANCE_FILE = 'orca-host-instance.json'
export const LEGACY_COMPOSIO_SETUP_HOMES_FILE = 'orca-composio-setup-homes.json'
export const LEGACY_RELAY_REGION_PREFERENCE_FILE = 'orca-relay-region-preference.json'
export const LEGACY_RUNTIME_METADATA_FILE_NAME = 'orca-runtime.json'
export const LEGACY_RUNTIME_RESTARTING_FILE = 'orca-runtime-restarting.json'
export const LEGACY_ENVIRONMENTS_FILE = 'orca-environments.json'
export const LEGACY_ENVIRONMENT_SIDECAR_FILE = 'orca-environment-sidecar.json'
export const LEGACY_EXTENSION_API_TOKEN_FILE = 'orca-extension-api-token.json'
export const LEGACY_EXTENSION_ORIGINAL_MANIFEST_FILE = 'orca-original-manifest.json'
export const LEGACY_EXTENSION_WORKER_WRAPPER_FILE = 'orca-background.js'
export const LEGACY_WSL_HOST_DEPLOYMENTS_FILE = 'orca-wsl-host-deployments.json'
export const LEGACY_WSL_HOST_WAKE_FILE = 'orca-wsl-host-wake.json'
export const LEGACY_WSL_HOSTS_KEPT_FOR_PEERS_FILE = 'orca-wsl-hosts-kept-for-peers.json'
export const LEGACY_WSL_BRIDGE_SCRIPT_FILE = 'orca-wsl-bridge.ps1'
export const LEGACY_REQUIRED_UPDATE_FILE = 'required-orca-update.json'
export const LEGACY_INSTRUCTIONS_PATCH_FILE = 'orca-instructions.patch.json'
export const LEGACY_DAEMON_ACTIVE_FILE = 'orcad-active.json'
export const LEGACY_DAEMON_MACHINE_FILE = 'orcad-machine.json'
export const LEGACY_DAEMON_IDLE_STOP_FILE = 'orcad-idle-stop.json'
export const LEGACY_DAEMON_HELD_FENCE_TOKENS_FILE = 'orcad-held-fence-tokens.json'
// `<server data root>/orcad-stop-receipts/`: what a stopped 1.7.x server wrote back.
export const LEGACY_DAEMON_STOP_RECEIPTS_DIR = 'orcad-stop-receipts'
// Desktop userData folders for moves from the SSH relay and between WSL projects.
export const LEGACY_LOFTD_MIGRATION_BLOBS_DIR = 'orcad-migration-blobs'
export const LEGACY_LOFTD_MIGRATION_STAGING_DIR = '.orcad-migration-staging'
export const LEGACY_LOFTD_MIGRATION_CUTOVERS_DIR = 'orcad-migration-cutovers'
export const LEGACY_WSL_MOVE_CUTOVERS_DIR = 'orcad-migration-cutovers-wsl'
export const LEGACY_WSL_MOVE_OWED_ABORTS_DIR = 'orcad-migration-wsl-owed-aborts'
export const LEGACY_DAEMON_PENDING_ACTIVATION_FILE = 'orcad-pending-activation.json'
export const LEGACY_DAEMON_UPDATE_NOTICE_FILE = 'orcad-update-notice.json'
export const LEGACY_DAEMON_PROCESS_FILE = '.orcad-process.json'
// `<server data root>/orcad-secret-store-<machine tag>.json`: the server's credential key record.
export const LEGACY_SECRET_STORE_FILE_PREFIX = 'orcad-secret-store-'
export const LEGACY_DAEMON_LOG_FILE = 'orcad.log'
export const LEGACY_SERVE_LOG_FILE = 'orca-serve.log'
// systemd user unit `<prefix>[-<profile>].service` that `serve service install` registered.
export const LEGACY_SERVE_SYSTEMD_UNIT_PREFIX = 'orca-serve'
// Files inside a deployed server slot and its release assets; 1.7.x desktops launch and verify these.
export const LEGACY_SERVER_LAUNCHER_FILE = 'orcad.js'
export const LEGACY_SERVER_ENTRY_FILE = 'orcad-server.js'
export const LEGACY_SIDECAR_BINARY = 'orca-sidecar'
export const LEGACY_TERMINAL_HOST_BINARY = 'orca-terminal-host'
export const LEGACY_PROVIDER_EXEC_BINARY = 'orca-provider-exec'
export const LEGACY_LOCAL_BUILD_FILE = 'orca-local-build.json'
export const LEGACY_SERVER_CHECKSUMS_FILE = 'orca-server-sha256sums.txt'
export const LEGACY_WINDOWS_CLI_LAUNCHER_FILE = 'bin/orca.exe'
// Under `~/.orca-remote`, shared with 1.7.x desktops installing on the same host.
export const LEGACY_STATE_SNAPSHOTS_DIR = 'orcad-state-snapshots'
export const LEGACY_MACHINE_CLAIM_ARBITER_DIR = 'orcad-machine.arbiter'
export const LEGACY_ACTIVATION_TRANSACTION_DIR = '.orcad-activation-transaction'
export const LEGACY_FENCE_OWNER_FILE = '.orca-fence-owner'
/** Server slots are `<prefix>-<version>` folders. */
export const LEGACY_SERVER_SLOT_PREFIX = 'orcad'
// Hidden marker and bookkeeping files next to user data (Codex homes, overlays, task folders, temp folders).
export const LEGACY_CONFIG_SETTINGS_BASELINE_FILE = '.orca-config-settings-baseline.json'
export const LEGACY_HISTORY_CLEANUP_STAMP_FILE = '.orca-history-cleanup-stamp.json'
export const LEGACY_HISTORY_CLEANUP_FILE = '.orca-history-cleanup.json'
export const LEGACY_HISTORY_COPIES_KEPT_ADDED_FILE = '.orca-history-copies-kept.added.jsonl'
export const LEGACY_HISTORY_COPIES_KEPT_FILE = '.orca-history-copies-kept.json'
export const LEGACY_HISTORY_COPIES_OVERSIZED_FILE = '.orca-history-copies-oversized.json'
export const LEGACY_HISTORY_SETTLED_CONFLICTS_FILE = '.orca-history-settled-conflicts.json'
export const LEGACY_HOOK_TRUST_PROVENANCE_FILE = '.orca-hook-trust-provenance.json'
export const LEGACY_OPENCODE_OVERLAY_MANIFEST_FILE = '.orca-opencode-overlay-manifest.json'
export const LEGACY_PI_OVERLAY_MANIFEST_FILE = '.orca-pi-overlay-manifest.json'
export const LEGACY_OMP_OVERLAY_MIGRATION_MARKER_FILE = '.orca-omp-overlay-migration-complete'
export const LEGACY_TEMP_OWNER_FILE = '.orca-owner.json'
export const LEGACY_WORKTREE_PREP_FILE = '.orca-prep.json'
export const LEGACY_TASK_FOLDER_FILE = '.orca-task-folder.json'
export const LEGACY_SESSION_COPY_ASIDE_SUFFIX_NAME = '.orca-legacy-copy'
export const LEGACY_SESSION_COPY_ASIDE_INFIX = '.orca-legacy-copy.'
export const LEGACY_SKILL_DIGESTS_FOLDER = '.orca-skill-digests'
export const LEGACY_SKILL_OLD_MARKER = '.orca-old-'
export const LEGACY_SKILL_BACKUPS_FOLDER = '.orca-skill-backups'
export const LEGACY_TERMINAL_ATTRIBUTION_DIR = 'orca-terminal-attribution'
export const LEGACY_PACKED_REFS_OWNER_FILE = 'packed-refs.orca-owner'
// Codex and Claude homes: a history pass's unshare marker, conflict folders and the copies trash.
export const LEGACY_HISTORY_COPIES_QUIET_FILE = '.orca-history-copies-quiet'
export const LEGACY_CODEX_UNSHARE_PENDING_FILE = '.orca-unshare-pending'
export const LEGACY_PROFILE_MERGE_SUFFIX = '.orca-profile-merge'
export const LEGACY_CODEX_COPIES_TRASH_DIR = '.orca-copies-trash.orca-profile-merge'
// Codex history data folders and Claude profile markers: still written under these names in 1.8.0.
export const LEGACY_CODEX_SET_ASIDE_ROLLOUTS_DIR = '.orca-set-aside-rollouts'
export const LEGACY_CODEX_PRE_SHARE_DATABASES_DIR = '.orca-pre-share-db'
export const LEGACY_CODEX_MEMORIES_MIGRATION_DIR = '.orca-memories-migration'
export const LEGACY_CLAUDE_PROFILE_LINK_SUFFIX = '.orca-profile-link'
export const LEGACY_CLAUDE_PROFILE_CONFLICT_SUFFIX = '.orca-profile-conflict'

// --- 2. Locks, sockets, pipes and pids (held next to the new names while 1.7.x may still run) -----
export const LEGACY_DAEMON_LOCK_FILE = 'orcad.lock'
export const LEGACY_DAEMON_STATE_MUTATION_LOCK_FILE = 'orcad-state-mutation.lock'
export const LEGACY_DAEMON_STATE_SOCKET_FILE = 'orcad-state.server.sock'
export const LEGACY_WSL_CLI_LOCK_FILE = '.orca-wsl-cli.lock'
export const LEGACY_INSTALL_LOCK_HOLDER_TAG = 'orca-install-lock-holder'
export const LEGACY_WSL_DISTRO_HOLDER_MARKER = 'orca-wsl-distro-holder'
export const LEGACY_TERMINAL_HOST_PIPE_PREFIX = '\\\\?\\pipe\\orca-terminal-host-v'
export const LEGACY_PTY_HOST_PIPE_PREFIX = '\\\\.\\pipe\\orca-pty-host-v1-'
export const LEGACY_RUNTIME_RPC_PIPE_PREFIX = '\\\\.\\pipe\\orca-'
export const LEGACY_RELAY_PIPE_PREFIX = '\\\\.\\pipe\\orca-relay-'
export const LEGACY_AGENT_PIPE_PREFIX = '\\\\.\\pipe\\orca-agent-'
export const LEGACY_CGROUP_SCOPE_PREFIX = 'app-orca-'
// Shared with daemons and profiles of a 1.7.x app that may still run; daemons of protocol 74 keep them.
export const LEGACY_DAEMON_SCOPE_UNIT_PREFIX = 'orca-daemon-'
export const LEGACY_TERMINAL_HOST_SCOPE_UNIT_PREFIX = 'orca-terminal-host-'
export const LEGACY_TERMINAL_SLICE_PREFIX = 'orca_ptys_'
export const LEGACY_TERMINAL_PTY_SCOPE_UNIT_PREFIX = 'orca_pty_'
export const LEGACY_PROVIDER_SCOPE_UNIT_PREFIX = 'orca_provider_'
export const LEGACY_SHORT_DAEMON_SOCKET_DIR_PREFIX = '/tmp/.orca-daemon-'
export const LEGACY_HOST_TERMINAL_LEDGER_DIR = 'orca-daemon-host-terminals'
// macOS port-scan lock folder `/private/var/tmp/orca-port-scan-<uid>`, shared by 1.7.x and 1.8.x apps.
export const LEGACY_PORT_SCAN_LOCK_DIR_PREFIX = 'orca-port-scan-'
// Markers and folders 1.8.0 keeps under their 1.7.x names (Codex homes, worktrees, bots).
export const LEGACY_CODEX_MANAGED_HOME_MARKER = '.orca-managed-home'
export const LEGACY_CODEX_LINKED_MANAGED_HOME_MARKER = '.orca-managed-home-linked'
export const LEGACY_CODEX_RESOURCE_COPIES_DIR = '.orca-resource-copies'
export const LEGACY_CODEX_SESSION_COPIES_DIR = '.orca-session-copies'
export const LEGACY_CODEX_DEFAULT_HOME_SENTINEL = '/.orca-default-codex-home'
export const LEGACY_WORKTREE_PREPARATION_DIR = '.orca-preparing'
export const LEGACY_WORKTREE_TRASH_DIR = '.orca-worktree-trash'
export const LEGACY_WORKTREE_TRASH_SIBLING_PREFIX = '.orca-trash-'
export const LEGACY_WORKTREE_TRASH_ROLLBACK_MARKER = '-orca-restored-'
export const LEGACY_BOT_MEMORY_PILOT_FILE = '.orca-memory-pilot'
export const LEGACY_CLAUDE_SIGN_IN_BROWSER_HELPER = '.orca-sign-in-browser'

// --- 3. Host, remote-host and WSL folders --------------------------------------------------------
export const LEGACY_DOT_DIR = '.orca'
export const LEGACY_REMOTE_DIR = '.orca-remote'
/** `~/.orca-<machine key prefix>` on remote hosts. */
export const LEGACY_MACHINE_DIR_PREFIX = '.orca-'
export const LEGACY_MACHINE_DIR_PATTERN = /^\.orca-[a-f0-9]{8}$/u
export const LEGACY_WSL_DOT_DIR = '.orca-wsl'
export const LEGACY_WSL_HOOK_RELAY_DIR = '.orca-wsl/hook-relay'
export const LEGACY_WSL_BROWSER_NETWORK_RELAY_DIR = '.orca-wsl/browser-network'
export const LEGACY_WSL_DATA_DIR = '.local/share/orca'
export const LEGACY_WSL_CODEX_ACCOUNTS_MARKER = '/.local/share/orca/codex-accounts/'
export const LEGACY_AGENT_HOOKS_DIR = '/.orca/agent-hooks/'
export const LEGACY_MANAGED_HOOKS_TMP_PREFIX = 'orca-managed-hooks-'
/** `<agent config>.orca-held-<instance hash>`: a config held while an MCP removal decides. */
export const LEGACY_MCP_AGENT_FILE_HELD_INFIX = '.orca-held-'

// --- 4. Files in workspaces, repositories and plugin folders -------------------------------------
// `<folder>/.orca/{bot-tools.json,agent-files-ledger.json,sign-in/}`, plugin `.orca/{types,shots}`: LEGACY_DOT_DIR.
export const LEGACY_REPO_CONFIG_FILE = 'orca.yaml'
export const LEGACY_PLUGIN_MANIFEST_FILE = 'orca-plugin.json'

// --- 5. Renderer localStorage and sessionStorage keys (each LEGACY_STORAGE_* export is one key) -----
export const LEGACY_STORAGE_AGENT_CLI_UPDATE_CARD_V1 = 'orca.agentCliUpdateCard.v1'
export const LEGACY_STORAGE_AI_VAULT_TERMINAL_SESSION_NAMES_V1 =
  'orca.aiVault.terminalSessionNames.v1'
export const LEGACY_STORAGE_AI_VAULT_VIEW_OPTIONS_V1 = 'orca.aiVault.viewOptions.v1'
export const LEGACY_STORAGE_BOTS_IMPORT_NUDGE_DISMISSED = 'orca.bots.import-nudge-dismissed'
export const LEGACY_STORAGE_BOTS_PANEL_CLOSED = 'orca.bots.panelClosed'
export const LEGACY_STORAGE_BOTS_PANEL_FOLDS = 'orca.bots.panelFolds'
export const LEGACY_STORAGE_BROWSER_ANNOTATE_PALETTE_POSITION =
  'orca.browser.annotate-palette-position'
export const LEGACY_STORAGE_BROWSER_ANNOTATE_PALETTE_POSITION_V2 =
  'orca.browser.annotate-palette-position-v2'
export const LEGACY_STORAGE_BROWSER_COOKIE_IMPORT_LAST_USED_SOURCE =
  'orca.browser.cookieImport.lastUsedSource'
export const LEGACY_STORAGE_BROWSER_COOKIE_IMPORT_ONLY_PAGE_SITE =
  'orca.browser.cookieImport.onlyPageSite'
export const LEGACY_STORAGE_BROWSER_MARKUP_DRAW_HINT_SEEN = 'orca.browser.markup-draw-hint-seen'
export const LEGACY_STORAGE_BROWSER_USE_ENABLED = 'orca.browserUse.enabled'
export const LEGACY_STORAGE_BROWSER_USE_ENABLED_MIGRATED_TO_SETTINGS =
  'orca.browserUse.enabled.migratedToSettings'
export const LEGACY_STORAGE_CSV_COLUMN_WIDTHS_V1 = 'orca.csv.column-widths.v1'
export const LEGACY_STORAGE_DESKTOP_CREATED_SERVER_TABS_V1 = 'orca.desktop-created-server-tabs.v1'
export const LEGACY_STORAGE_DEVELOPER_PERMISSIONS_LOCAL_NETWORK_LAST_SUCCESS_V1 =
  'orca.developer-permissions.local-network-last-success.v1'
export const LEGACY_STORAGE_FEATURE_WALL_COMPLETED_AGENT_STEPS_V1 =
  'orca.featureWall.completedAgentSteps.v1'
export const LEGACY_STORAGE_FEATURE_WALL_COMPLETED_REVIEW_STEPS_V1 =
  'orca.featureWall.completedReviewSteps.v1'
export const LEGACY_STORAGE_FEATURE_WALL_COMPLETED_WORKBENCH_STEPS_V1 =
  'orca.featureWall.completedWorkbenchSteps.v1'
export const LEGACY_STORAGE_FEATURE_WALL_COMPLETED_WORKFLOWS_V1 =
  'orca.featureWall.completedWorkflows.v1'
export const LEGACY_STORAGE_FEATURE_WALL_VISITED_AGENT_STEPS_V1 =
  'orca.featureWall.visitedAgentSteps.v1'
export const LEGACY_STORAGE_FEATURE_WALL_VISITED_REVIEW_STEPS_V1 =
  'orca.featureWall.visitedReviewSteps.v1'
export const LEGACY_STORAGE_FEATURE_WALL_VISITED_WORKBENCH_STEPS_V1 =
  'orca.featureWall.visitedWorkbenchSteps.v1'
export const LEGACY_STORAGE_FEATURE_WALL_VISITED_WORKFLOWS_V1 =
  'orca.featureWall.visitedWorkflows.v1'
export const LEGACY_STORAGE_FEEDBACK_DRAFT_ACROSS_UPDATE = 'orca.feedbackDraftAcrossUpdate'
export const LEGACY_STORAGE_GITHUB_PROJECT_COLUMN_WIDTHS = 'orca.githubProject.columnWidths'
export const LEGACY_STORAGE_GITHUB_PROJECT_HIDDEN_COLUMNS = 'orca.githubProject.hiddenColumns'
export const LEGACY_STORAGE_GITHUB_PROJECT_ROADMAP_ZOOM = 'orca.githubProject.roadmapZoom'
export const LEGACY_STORAGE_JIRA_BOARD_COLUMN_ORDER_V1 = 'orca.jira.board-column-order.v1'
export const LEGACY_STORAGE_JIRA_COPY_PROMPT_TEMPLATE_V1 = 'orca.jira.copy-prompt-template.v1'
export const LEGACY_STORAGE_JIRA_HAS_WORKSPACE_V1 = 'orca.jira.has-workspace.v1'
export const LEGACY_STORAGE_JIRA_LIST_COLUMNS_V1 = 'orca.jira.list-columns.v1'
export const LEGACY_STORAGE_JIRA_VIEW_MODE_V1 = 'orca.jira.view-mode.v1'
export const LEGACY_STORAGE_LINEAR_ISSUE_VIEW_V1 = 'orca.linear.issue-view.v1'
export const LEGACY_STORAGE_LINEAR_TICKETS_SKILL_SETUP_DISMISSED =
  'orca.linearTicketsSkill.setupDismissed'
export const LEGACY_STORAGE_MAIN_PANE_RESUME_BANNERS_SHOWN = 'orca.mainPaneResumeBannersShown'
export const LEGACY_STORAGE_MERMAID_DIAGRAM_SIZES = 'orca.mermaid.diagramSizes'
export const LEGACY_STORAGE_MERMAID_PELE_DIAGRAM_SIZES = 'orca.mermaid.peleDiagramSizes'
export const LEGACY_STORAGE_MOBILE_SIDEBAR_ONBOARDING_DISMISSED =
  'orca.mobile.sidebar-onboarding-dismissed'
export const LEGACY_STORAGE_NATIVE_CHAT_RECENT_MENTIONS = 'orca.nativeChat.recentMentions'
export const LEGACY_STORAGE_NOTEBOOK_PYTHON_ENVIRONMENTS = 'orca.notebookPythonEnvironments'
export const LEGACY_STORAGE_ORCHESTRATION_ENABLED = 'orca.orchestration.enabled'
export const LEGACY_STORAGE_ORCHESTRATION_SETUP_DISMISSED = 'orca.orchestration.setupDismissed'
export const LEGACY_STORAGE_PDF_SCALE_PREFERENCES_V1 = 'orca.pdf.scale-preferences.v1'
export const LEGACY_STORAGE_PERF_NOTICES_V1 = 'orca.perfNotices.v1'
export const LEGACY_STORAGE_PLUGIN_APP_THEME_LAST_APPLIED = 'orca.pluginAppTheme.lastApplied'
export const LEGACY_STORAGE_PREVIEW_LINK_ROUTING_PREFERENCE_DIALOG =
  'orca.previewLinkRoutingPreferenceDialog'
export const LEGACY_STORAGE_QUICK_OPEN_HISTORY_V1 = 'orca.quick-open-history.v1'
export const LEGACY_STORAGE_SETUP_GUIDE_TELEMETRY_COMPLETED_STEPS_V1 =
  'orca.setupGuideTelemetryCompletedSteps.v1'
export const LEGACY_STORAGE_SEVERED_TERMINAL_DAEMON_BANNER_DISMISSED =
  'orca.severedTerminalDaemonBanner.dismissed'
export const LEGACY_STORAGE_TERMINAL_PANE_SPLIT_TELEMETRY_V1 = 'orca.terminalPaneSplitTelemetry.v1'
export const LEGACY_STORAGE_WEB_APP_RAIL_DEFAULTS_COHORT_V1 = 'orca.web.appRailDefaultsCohort.v1'
export const LEGACY_STORAGE_WEB_DEFAULTS_COHORT_V1 = 'orca.web.defaultsCohort.v1'
export const LEGACY_STORAGE_WEB_E2EE_V2_HOSTS_V1 = 'orca.web.e2eeV2Hosts.v1'
export const LEGACY_STORAGE_WEB_GITHUB_CACHE_V1 = 'orca.web.githubCache.v1'
export const LEGACY_STORAGE_WEB_KEYBINDINGS_V1 = 'orca.web.keybindings.v1'
export const LEGACY_STORAGE_WEB_NON_MAC_SEARCH_KEYBINDING_SEED_V1 =
  'orca.web.nonMacSearchKeybindingSeed.v1'
export const LEGACY_STORAGE_WEB_ONBOARDING_V1 = 'orca.web.onboarding.v1'
export const LEGACY_STORAGE_WEB_PENDING_EXPLORER_ROOTS_V1 = 'orca.web.pendingExplorerRoots.v1'
export const LEGACY_STORAGE_WEB_RUNTIME_ENVIRONMENT_V1 = 'orca.web.runtimeEnvironment.v1'
export const LEGACY_STORAGE_WEB_SEARCH_KEYBINDING_SEED_V1 = 'orca.web.searchKeybindingSeed.v1'
export const LEGACY_STORAGE_WEB_SETTINGS_V1 = 'orca.web.settings.v1'
export const LEGACY_STORAGE_WEB_UI_V1 = 'orca.web.ui.v1'
export const LEGACY_STORAGE_WEB_WORKSPACE_SESSION_V1 = 'orca.web.workspaceSession.v1'
export const LEGACY_STORAGE_WORKSPACE_BOARD_MOVED_HINT_SEEN_V1 =
  'orca.workspaceBoardMovedHintSeen.v1'
export const LEGACY_STORAGE_WORKSPACE_CLEANUP_UNSAVED_EDITOR_REPORTER_ID =
  'orca.workspaceCleanup.unsavedEditorReporterId'
export const LEGACY_STORAGE_WSL_DRIVE_UNC_RENDERER_REWRITES_V1 =
  'orca.wsl-drive-unc.renderer-rewrites.v1'
export const LEGACY_STORAGE_WSL_MOVE_RENDERER_REWRITES_V1 = 'orca.wsl-move.renderer-rewrites.v1'
export const LEGACY_STORAGE_LAZY_CHUNK_RELOAD_ATTEMPTED = 'orca:lazy-chunk-reload-attempted'
export const LEGACY_STORAGE_LAZY_CHUNK_RESTART_ATTEMPTED = 'orca:lazy-chunk-restart-attempted'
export const LEGACY_STORAGE_NATIVE_CHAT_COMPOSER_DRAFT_JOURNAL_V1 =
  'orca:nativeChatComposerDraftJournal:v1'
export const LEGACY_STORAGE_PR_COMMENT_PRESENTATION = 'orca:pr-comment-presentation'
export const LEGACY_STORAGE_RENDER_DESYNC_SENTINEL = 'orca:render-desync-sentinel'
export const LEGACY_STORAGE_STRUCTURED_AGENT_LAUNCH_CANCELLED_SESSIONS_V1 =
  'orca:structuredAgentLaunchCancelledSessions:v1'
export const LEGACY_STORAGE_STRUCTURED_AGENT_LAUNCHES_V1 = 'orca:structuredAgentLaunches:v1'
export const LEGACY_STORAGE_TERMINAL_STARTUP_TIMING = 'orca:terminal-startup-timing'
export const LEGACY_STORAGE_DEBUG_SHOW_SIGNOUT_CARD = 'orca-debug-show-signout-card'
export const LEGACY_STORAGE_FLOATING_TERMINAL_PANEL_BOUNDS_V1 =
  'orca-floating-terminal-panel-bounds-v1'
export const LEGACY_STORAGE_FLOATING_TERMINAL_PANEL_VIEW_STATE_V1 =
  'orca-floating-terminal-panel-view-state-v1'
export const LEGACY_STORAGE_FLOATING_TERMINAL_TRIGGER_POSITION_V2 =
  'orca-floating-terminal-trigger-position-v2'
// Keys that end in an id: migrate by prefix (drafts and the unsent outbox are user data).
export const LEGACY_NATIVE_CHAT_DRAFT_KEY_PREFIX = 'orca:nativeChatComposerDraft:v1:'
export const LEGACY_STRUCTURED_SESSION_OUTBOX_KEY_PREFIX =
  'orca:desktopStructuredAgentSessionOutbox:v1:'
export const LEGACY_PAIRED_HOST_LIST_KEY_PREFIX = 'orca.bots.pairedHostList.v2:'
export const LEGACY_PREFLIGHT_BANNER_KEY_PREFIX = 'orca.preflightBanner.dismissed.'
export const LEGACY_TERMINAL_SHORTCUT_NOTICE_KEY_PREFIX = 'orca.terminalShortcutCapturedNotice.'
export const LEGACY_CONNECTOR_RETURN_KEY_PREFIX = 'orca.bots.connectorReturn.v1.'
export const LEGACY_COPY_CONTEXT_HINT_KEY_PREFIX = 'orca.copy-context-hint.'
export const LEGACY_LINEAR_CURSOR_PREFIX = 'orca.linear.v1.'
// IndexedDB database names (renderer and web client).
export const LEGACY_INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS = 'orca-native-chat-composer-drafts'
export const LEGACY_INDEXEDDB_AI_VAULT_SESSION_LISTS = 'orca-ai-vault-session-lists'
export const LEGACY_INDEXEDDB_WEB_DEVICE_KEYS = 'orca-web-device-keys'

// --- 6. SQLite columns, indexes and values in agent-session/orchestration/bot databases -----------
export const LEGACY_SESSION_ID_COLUMNS = [
  'coordinator_orca_session_id',
  'coordinator_orca_session_id_generation',
  'creator_orca_session_id',
  'assignee_orca_session_id'
] as const
export const LEGACY_SESSION_ID_FIELDS = [
  'coordinatorOrcaSessionId',
  'creatorOrcaSessionId',
  'assigneeOrcaSessionId'
] as const
/** Item ids `orca:<kind>` (orca:codex, orca:claude, orca:bot, …): range scans use [prefix, end). */
export const LEGACY_ITEM_ID_PREFIX = 'orca:'
export const LEGACY_ITEM_ID_RANGE_END = 'orca;'
/** Session addresses; SQL compares `substr(x, 1, 16)` against it. */
export const LEGACY_SESSION_ADDRESS = 'orca_session_id:'
/** `actor.kind`, `provider`, `source` and other discriminants stored as JSON. */
export const LEGACY_ACTOR_KIND = 'orca'
export const LEGACY_MANAGED_RUNTIME_ID_PREFIX = 'managed-orcad:'
export const LEGACY_SERVE_RUNTIME_DAEMON_NAME = 'orcad'
/** orchestration.db indexes named after the old columns (1.8.0 rebuilds them under new names). */
export const LEGACY_ORCHESTRATION_SESSION_INDEXES = [
  'idx_runs_coordinator_orca_session_id',
  'idx_dispatch_assignee_orca_session_id',
  'idx_dispatch_creator_orca_session_id',
  'idx_dispatch_assignee_orca_session_backfill',
  'idx_dispatch_creator_orca_session_backfill',
  'idx_dispatch_active_creator_orca_session'
] as const
/** Mail senders Agent Loft itself used (`from_handle`); 1.7.1 already writes items as agent-loft:items. */
export const LEGACY_ITEMS_MAIL_SENDER = 'orca:items'
export const LEGACY_AUTOMATIONS_MAIL_SENDER = 'orca:automations'
export const LEGACY_BACKGROUND_TASKS_MAIL_SENDER = 'orca:background-tasks'
export const LEGACY_SIDE_CHAT_MAIL_SENDER = 'orca:side-chat'
/** `taken_by` of a question Agent Loft itself took, and `MailTaker.kind`. */
export const LEGACY_MAIL_TAKER = 'orca'
/** agent-identities.db: the session id column and its reverse-lookup index. */
export const LEGACY_IDENTITY_SESSION_COLUMN = 'orca_session_id'
export const LEGACY_IDENTITY_SESSION_INDEX = 'provider_links_by_orca_session'

// --- 7. Settings and persisted JSON keys and values (profile-state.db, worktree metadata) ---------
export const LEGACY_SETTINGS_KEYS = [
  'trustedOrcaHooks',
  'deleteOrcaChatsWithWorkspace',
  'orcaChatHistoryNoticeEligible',
  'orcaCreatedAt',
  'orcaCreationSource',
  'orcaCreationWorkspaceLayout',
  'knownOrcaLayouts'
] as const
export const LEGACY_SHORTCUT_POLICY_FIRST = 'orca-first'
export const LEGACY_FEATURE_TIP_CLI = 'orca-cli'

// --- 8. Electron session partitions (cookies and logins of the built-in browser) -----------------
export const LEGACY_BROWSER_PARTITION = 'persist:orca-browser'
export const LEGACY_BROWSER_ROUTE_PARTITION_PREFIX = 'persist:orca-browser-v'
export const LEGACY_BROWSER_SSH_PARTITION_PREFIX = 'persist:orca-browser-v1-'
export const LEGACY_BROWSER_UNMINTED_PARTITION_PREFIX = 'persist:orca-browser-unminted-'
export const LEGACY_BROWSER_SESSION_PARTITION_PREFIX = 'persist:orca-browser-session-'
export const LEGACY_PROFILE_PARTITION_PREFIX = 'persist:orca-profile-'
export const LEGACY_PLUGIN_PARTITION_PREFIX = 'persist:orca-plugin-'
/** What every partition above starts with; `Partitions/orca-<rest>` is its folder. */
export const LEGACY_PARTITION_NAME_PREFIX = 'persist:orca-'
export const LEGACY_PARTITION_FOLDER_PREFIX = 'orca-'
export const LEGACY_PARTITION_PATTERN = /^persist:orca-[A-Za-z0-9_-]+$/
export const LEGACY_ROUTE_PARTITION_PATTERN = /^persist:orca-browser-v1-[a-f0-9]{64}$/

// --- 9. URL schemes whose origin keeps data, and links stored in chat history ---------------------
export const LEGACY_PLUGIN_FRAME_SCHEME = 'orca-plugin-frame'
export const LEGACY_PLUGIN_FRAME_PROTOCOL = 'orca-plugin-frame:'
export const LEGACY_IMAGE_REFERENCE_SCHEME = 'orca-image:'
export const LEGACY_VISUAL_DIRECTIVE_MARKER = '::orca-visual{'
export const LEGACY_IDEA_DIRECTIVE_MARKER = '::orca-idea{'
/** Webhook cards in transcripts before webhooks left the app; read to drop them, never written. */
export const LEGACY_WEBHOOK_DIRECTIVE_MARKER = '::orca-webhook{'

// --- 10. Written into other programs' configuration ------------------------------------------------
/** ~/.copilot/hooks/orca.json and the Claude Code theme file. */
export const LEGACY_COPILOT_HOOK_FILE = 'orca.json'
export const LEGACY_GROK_HOOK_FILE = 'orca-status.json'
export const LEGACY_KIRO_HOOK_FILE = 'orca-agent-status.json'
export const LEGACY_AGENT_STATUS_EXTENSION_FILE = 'orca-agent-status.ts'
// The other Pi-family extensions in `<agent dir>/extensions`, and the line that marks them as ours.
export const LEGACY_PI_TITLEBAR_EXTENSION_FILE = 'orca-titlebar-spinner.ts'
export const LEGACY_PI_PREFILL_EXTENSION_FILE = 'orca-prefill.ts'
export const LEGACY_PI_MANAGED_EXTENSION_MARKER = '@orca-managed-pi-extension'
export const LEGACY_PI_MCP_SERVERS_EXTENSION_FILE = 'orca-mcp-servers.ts'
export const LEGACY_CODEX_HOOKS_BACKUP_FILE = 'hooks.json.pre-orca'
export const LEGACY_CODEX_PROFILE_NAME = 'orca-agent-status'
export const LEGACY_CODEX_PROFILE_BLOCK_START = '# BEGIN ORCA AGENT STATUS HOOKS'
export const LEGACY_CODEX_PROFILE_BLOCK_END = '# END ORCA AGENT STATUS HOOKS'
export const LEGACY_CLAUDE_HOOK_PLUGIN = 'orca-status-hooks'
export const LEGACY_CLAUDE_AGENT_VIEW_FILE = 'orca-agent-view.json'
/** The Claude Code command the agent-view mod registered, bound as `command:<name>` in keybindings.json. */
export const LEGACY_CLAUDE_AGENT_VIEW_COMMAND = 'orca-agent-view'
export const LEGACY_CLAUDE_MANAGED_FILE = 'orca-managed.json'
/** `owner` inside the agent-view marker; 1.8.0 keeps writing it so both versions recognise the file. */
export const LEGACY_CLAUDE_AGENT_VIEW_OWNER = 'stablyai/orca/claude-agent-view'
export const LEGACY_MANAGED_PLUGIN_MARKER =
  'Managed by Orca. Do not edit; changes may be overwritten.'
export const LEGACY_DSH_BLOCK_START =
  '# >>> orca-managed-dsh-hooks (managed by Orca; do not edit) >>>'
export const LEGACY_KIMI_BLOCK_START =
  '# >>> orca-managed-kimi-hooks (managed by Orca; do not edit) >>>'
export const LEGACY_DSH_BLOCK_END = '# <<< orca-managed-dsh-hooks <<<'
export const LEGACY_KIMI_BLOCK_END = '# <<< orca-managed-kimi-hooks <<<'
/** `id` of the DSH patch row inside the managed block. */
export const LEGACY_DSH_ROW_ID = 'orca-agent-hooks'
export const LEGACY_MCP_BLOCK_START = '# BEGIN ORCA MCP SERVERS'
export const LEGACY_MCP_BLOCK_END = '# END ORCA MCP SERVERS'
export const LEGACY_HERMES_VISUALS_SECTION_ID = 'orca.inline-visuals'
/** `<hermes home>/plugins/orca-status` and its entry in config.yaml `plugins`. 1.8.0 keeps this name. */
export const LEGACY_HERMES_PLUGIN_NAME = 'orca-status'
/** Antigravity hooks.json bundle key holding Agent Loft's hooks (beside user entries). */
export const LEGACY_ANTIGRAVITY_HOOK_BUNDLE = 'orca-status'
// OpenCode/OpenCode 2/MimoCode status plugins (`<config>/plugins/<file>`, TUI copy `<stem>-tui/tui.js`).
export const LEGACY_OPENCODE_STATUS_PLUGIN_FILE = 'orca-opencode-status.js'
export const LEGACY_OPENCODE2_STATUS_PLUGIN_FILE = 'orca-opencode2-status.js'
export const LEGACY_MIMOCODE_STATUS_PLUGIN_FILE = 'orca-mimocode-status.js'
/** `<grok hooks file>.orca-cleaned-symlink`: records a cleanup made through a user's symlink. */
export const LEGACY_GROK_SYMLINK_CLEANUP_SUFFIX = '.orca-cleaned-symlink'
/** Codex hook command form marker. 1.8.0 keeps writing it: 1.7.x leaves a higher form alone. */
export const LEGACY_CODEX_HOOK_FORM_MARKER = 'orca-agent-hook-form='
/** `theme` in Claude Code's settings.json when it selects `themes/orca.json`. */
export const LEGACY_CLAUDE_THEME_SETTING = 'custom:orca'
/** Theme file under Claude Code's `themes/`. */
export const LEGACY_CLAUDE_THEME_FILE = 'orca.json'
/** Author and committer email of chat checkpoint commits. */
export const LEGACY_CHECKPOINT_AUTHOR_EMAIL = 'orca@users.noreply.github.com'
/** Claude Code theme name, KWallet application id, OAuth client_name, git checkpoint author. */
export const LEGACY_PRODUCT_NAME = 'Orca'

// --- 11. Keychain ----------------------------------------------------------------------------------
export const LEGACY_HEADLESS_SECRET_STORE_SERVICE = 'orca-headless-secret-store'

// --- 12. Windows --------------------------------------------------------------------------------
// %LOCALAPPDATA%\Orca and the Orca.Markdown/Orca.Tabular ProgIDs belong to upstream Orca: Agent Loft
// ships a portable ZIP and its builds already used %LOCALAPPDATA%\Agent Loft (patch 81), so nothing moves.
// Env names the Windows CLI launcher and .cmd hook scripts still read: Env names (M7b) below.

// --- 13. Theme plugin ids `stablyai.orca-*`: legacyKey in src/main/plugins/bootstrap/loft-bundles.json.

// --- 14. Reflog message of the local base-branch sync ---------------------------------------------
export const LEGACY_BASE_SYNC_REFLOG_PREFIX = 'orca: sync '

// --- 15. Plugin SDK and catalog names of <=1.7.x, read only to refuse them ------------------------
// The engines key, window global and module name. Generated `.orca/{types,shots}`: LEGACY_DOT_DIR.
export const LEGACY_PLUGIN_SDK_NAME = 'orca'
// A catalog repository's index; the second is the frozen catalog format 1 file.
export const LEGACY_PLUGIN_CATALOG_FILE = 'orca-catalog.json'
export const LEGACY_PLUGIN_MARKETPLACE_FILE = 'orca-marketplace.json'
// os.tmpdir() folders of plugin Git fetches; the startup sweep removes stale ones of either name.
export const LEGACY_PLUGIN_GIT_CLONE_TEMP_PREFIX = 'orca-plugin-git-'
export const LEGACY_PLUGIN_GIT_LS_REMOTE_TEMP_PREFIX = 'orca-plugin-ls-remote-'

// --- Key derivation, signatures and hashes: renaming one changes keys and ids already stored --------
export const LEGACY_SECRET_STORE_KEY_INFO = 'orca-headless-secret-store/v1'
export const LEGACY_SECRET_STORE_CHECK = 'orca-headless-secret-store/check'
export const LEGACY_DAEMON_START_KEY_INFO = 'orca daemon-client-start-key v1'
export const LEGACY_MCP_SERVER_SET_KEY_INFO = 'orca mcp-server-set-key v1'
export const LEGACY_CONNECTOR_HOST_PROOF_CONTEXT = 'orca-connector-host-proof/v1'
export const LEGACY_RELAY_HOST_PROOF_DOMAIN = 'orca-relay-host-proof/v1'
export const LEGACY_RELAY_HOST_CHALLENGE_DOMAIN = 'orca-relay-host-challenge/v1'
export const LEGACY_PUSH_HOST_PROOF_DOMAIN = 'orca-push-host-proof/v1'
export const LEGACY_PUSH_HOST_CHALLENGE_DOMAIN = 'orca-push-host-challenge/v1'
export const LEGACY_DEVICE_PROOF_DOMAIN = 'orca-device-proof/v1'
export const LEGACY_MOBILE_E2EE_V2_TRANSCRIPT_DOMAIN = 'orca-mobile-e2ee/v2/transcript'
export const LEGACY_DAEMON_AUDIT_INCARNATION_DOMAIN = 'orca:daemon-audit-eligibility:incarnation:v1'
export const LEGACY_REMOTE_TERMINAL_CREATE_DOMAIN = 'orca.remote-terminal-create.v2\0'
export const LEGACY_PLUGIN_TREE_HASH_DOMAIN = 'orca-plugin-tree-v1\0'
export const LEGACY_PLUGIN_MARKETPLACE_SOURCE_DOMAIN = 'orca-plugin-marketplace-source-v1\0'
export const LEGACY_HOST_INSTANCE_DOMAIN = 'orca-host-instance\0'
export const LEGACY_UNPACKED_EXTENSION_DOMAIN = 'orca-unpacked:'
export const LEGACY_LINEAR_CREATE_DOMAIN = 'orca-linear-create:'
// Claude conversation and prompt UUIDs derived from a chat id; Claude stores the conversations.
export const LEGACY_CLAUDE_SESSION_UUID_PREFIX = 'orca-claude:'
export const LEGACY_CLAUDE_PROMPT_UUID_DOMAIN = 'orca-claude:prompt'
export const LEGACY_AGENT_SESSION_CLAIM_DOMAIN = 'orca-agent-session-claim-v1'
export const LEGACY_AGENT_SESSION_WORKTREE_CLAIM_DOMAIN = 'orca-agent-session-worktree-v1'
// Plugin and catalog approvals are bound to these digests.
export const LEGACY_PLUGIN_APPROVAL_DOMAIN = 'orca-plugin-approval-v1'
export const LEGACY_PLUGIN_CATALOG_APPROVAL_DOMAIN = 'orca-plugin-catalog-approval-v1'
// Browser route partition names, binding fingerprints and storage scopes (the logins they hold).
export const LEGACY_BROWSER_ROUTE_PARTITION_DOMAIN = 'orca-browser-route-partition'
export const LEGACY_BROWSER_ROUTE_BINDING_DOMAIN = 'orca-browser-route-partition-binding'
export const LEGACY_BROWSER_ROUTE_SCOPE_DOMAIN = 'orca-browser-route-partition-scope'
export const LEGACY_BROWSER_ROUTE_PROFILE_COMPONENT = 'orca-profile'
export const LEGACY_BROWSER_HOST_STORAGE_IDENTITY_TAG = 'orca-browser-execution-host-storage'
export const LEGACY_LOCAL_SSH_BROWSER_IDENTITY_TAG = 'orca-local-ssh-browser'
export const LEGACY_PROFILE_MOVE_DOMAINS_DOMAIN = 'orca-profile-move-domains-v2:'
export const LEGACY_JOURNAL_PREFIX_HASH_DOMAIN = 'orca-journal-prefix-v1'
// A journal item Agent Loft minted before any provider echo; part of the stored item key.
export const LEGACY_JOURNAL_ITEM_PROVIDER = 'orca'
// The provider of the frames Agent Loft itself adds to journal items (reply boundaries, notices).
export const LEGACY_AGENT_SESSION_FRAME_PROVIDER = 'orca'
// Bot kickoff fingerprints of chats created by <=1.6.5.
export const LEGACY_BOT_KICKOFF = 'Orca: you were just created. Start your first-run setup.'
export const LEGACY_BOT_KICKOFF_SKILL_REFERENCE = 'skills get orca-cli --reference $1`$2'
// Cloud and phone features removed in 1.7.1 (M6 decides whether the code goes).
export const LEGACY_CONNECT_LOGIN_SEAL_INFO = 'orca connect login v1'
export const LEGACY_MOBILE_E2EE_PROTOCOL = 'orca-mobile-e2ee'
export const LEGACY_MOBILE_E2EE_V2_SALT_LABEL = 'orca-mobile-e2ee/v2/salt\0'
export const LEGACY_MOBILE_E2EE_V2_SESSION_LABEL = 'orca-mobile-e2ee/v2/session\0'

// --- Stored format and envelope markers ------------------------------------------------------------
// Sealed credential files: `<prefix>encrypted:<base64>` or `<prefix>plaintext:<text>`.
export const LEGACY_COMPOSIO_API_KEY_ENVELOPE = 'orca-composio-api-key:v1:'
export const LEGACY_DEEPSEEK_API_KEY_ENVELOPE = 'orca-deepseek-api-key:v1:'
export const LEGACY_MINIMAX_API_KEY_ENVELOPE = 'orca-minimax-api-key:v1:'
export const LEGACY_MINIMAX_COOKIE_ENVELOPE = 'orca-minimax-cookie:v1:'
export const LEGACY_OPENCODE_GO_API_KEY_ENVELOPE = 'orca-opencode-go-api-key:v1:'
export const LEGACY_OPENAI_COMPATIBLE_SPEECH_ENVELOPE = 'orca-openai-compatible-speech:v1:'
export const LEGACY_ZCODE_PLAN_API_KEY_ENVELOPE = 'orca-zcode-plan-api-key:v1:'
export const LEGACY_BROWSER_PASSWORD_VAULT_FORMAT = 'orca-browser-passwords-v1'
export const LEGACY_BROWSER_COOKIE_SNAPSHOT_FORMAT = 'orca-browser-session-cookies-v1'
export const LEGACY_CLOUD_SESSION_HOST_KEY_FORMAT = 'orcad-host-key-v1'
// The reason in `.git/worktrees/<name>/locked` while a worktree is being prepared.
export const LEGACY_WORKTREE_CREATE_PREPARATION_LOCK_PREFIX = 'orca-create-preparation:v1:'
// Clipboard text
export const LEGACY_COPIED_TAB_REFERENCE_LABEL = 'orcaTabId'
export const LEGACY_COPIED_SESSION_REFERENCE_LABEL = 'orcaSessionId'

// --- Custom URL schemes (M11a) ------------------------------------------------------------------
// Saved chats, pages and installed extension shims can hold URLs in these schemes, so 1.8.0 still
// registers and handles them next to the agent-loft-* schemes it mints. Remove with the aliases in 1.9.0.
export const LEGACY_DOC_PREVIEW_SCHEME = 'orca-preview'
export const LEGACY_MEDIA_PREVIEW_SCHEME = 'orca-media'
export const LEGACY_JIRA_IMAGE_SCHEME = 'orca-jira-image'
export const LEGACY_PLUGIN_IMAGE_SCHEME = 'orca-plugin-image'
export const LEGACY_CONNECTOR_AVATAR_SCHEME = 'orca-connector-avatar'
export const LEGACY_BROWSER_EXTENSION_API_SCHEME = 'orca-extension-api'

// --- Persisted and cross-version enum values -------------------------------------------------------
// Host lifecycle records that clients older than the writing slot read (M2b, M7).
export const LEGACY_LOFTD_STOP_COMPLETION_KIND = 'orcad_managed_stop_completion'
export const LEGACY_LOFTD_STOP_RETIREMENT_KIND = 'orcad_managed_stop_retirement'
export const LEGACY_LOFTD_STOP_COMPLETED_KIND = 'orcad_managed_stop_completed'
export const LEGACY_LOFTD_STOP_DECISION_KIND = 'orcad_managed_stop_decision'
export const LEGACY_LOFTD_STOP_CANCELLATION_KIND = 'orcad_managed_stop_cancellation'
export const LEGACY_LOFTD_IDLE_STOP_KIND = 'orcad_idle_stop'
export const LEGACY_LOFTD_LOCK_ROLE = 'orcad'
export const LEGACY_LOFTD_PROFILE_STATE_READY = 'orca_profile_state_ready'
// Values in profile files and settings.
export const LEGACY_ANTIGRAVITY_GOOGLE_SIGN_IN = 'orca'
export const LEGACY_EPHEMERAL_VM_CHECKOUT_MODE = 'orca-worktree'
export const LEGACY_EPHEMERAL_VM_CONNECTION_TYPE = 'orca-server'
export const LEGACY_CONNECTOR_SHARE_SOURCE = 'orca'
export const LEGACY_EXTERNAL_CONVERSATION_TURN = 'orca'
export const LEGACY_LINEAR_MODE = 'in-orca'
export const LEGACY_CHAT_HISTORY_PERF_NOTICE = 'orca-chat-history'
// Sent across versions: a structured agent's approval owner, and the CLI command names a 1.7.x
// worker environment may run (`orca` and `orca-ide` are still the Linux and Windows names).
export const LEGACY_APPROVAL_ENFORCEMENT = 'orca'
export const LEGACY_CLI_COMMAND = 'orca'
export const LEGACY_IDE_CLI_COMMAND = 'orca-ide'
export const LEGACY_DEV_CLI_COMMAND = 'orca-dev'
/** The second line of the `orca` dispatcher 1.7.x serve wrote to ~/.local/bin on Linux. */
export const LEGACY_BARE_DISPATCHER_MARKER = '# orca-serve-bare-orca-dispatcher'
/** The shell launcher bot prompts wrote up to 1.6.5 (transcripts still hold it). */
export const LEGACY_CLI_SHELL_LAUNCHER = '"${AGENT_LOFT_CLI_COMMAND:-orca}"'

// --- Wire names of relays already running on remote hosts --------------------------------------
// src/main/ssh/legacy-relay talks only to relay.js processes Orca <=1.4.224 started; no version
// deploys them again. The WSL guest relay prints the same ready line (relay version 0.1.0).
export const LEGACY_RELAY_CLI_METHOD = 'orca.cli'
export const LEGACY_RELAY_CLI_POST_OUTPUT_METHOD = 'orca.cli.postOutput'
export const LEGACY_RELAY_SENTINEL = 'ORCA-RELAY v0.1.0 READY\n'
export const LEGACY_RELAY_SENTINEL_PREFIX = 'ORCA-RELAY v'
export const LEGACY_RELAY_BRIDGE_CLIENT_ID_PREFIX = 'orca-legacy-relay-bridge:'
export const LEGACY_RELAY_WINDOWS_PIPE_PREFIX = 'orca-relay-'

// --- Wire names: managed server, CLI and desktop between 1.7.x and 1.8.0 (M7) ---------------------
// Keyed by the 1.8.0 name. A 1.8.0 receiver accepts both names; a sender uses the old name only
// with a peer that does not advertise runtime.loft-wire-names.v1 (src/shared/remote-runtime/protocol/
// loft-wire-names.ts). Remove once no supported peer predates 1.8.0.
/** RPC methods a 1.7.x server or desktop serves under these names. */
export const LEGACY_WIRE_RPC_METHODS: Readonly<Record<string, string>> = {
  'loftd.terminalCensus': 'orcad.terminalCensus',
  'loftd.migration.stageCatalog': 'orcad.migration.stageCatalog',
  'loftd.migration.commitCatalog': 'orcad.migration.commitCatalog',
  'loftd.migration.stageSnapshotChunk': 'orcad.migration.stageSnapshotChunk',
  'loftd.migration.stageBlobChunk': 'orcad.migration.stageBlobChunk',
  'loftd.migration.abortCatalog': 'orcad.migration.abortCatalog',
  'loftd.migration.abortCatalogByReference': 'orcad.migration.abortCatalogByReference',
  'loftd.migration.catalogState': 'orcad.migration.catalogState',
  'loftAccount.status': 'orcaAccount.status',
  'loftAccount.signIn.start': 'orcaAccount.signIn.start',
  'loftAccount.signIn.wait': 'orcaAccount.signIn.wait',
  'loftAccount.signIn.complete': 'orcaAccount.signIn.complete',
  'loftAccount.signIn.cancel': 'orcaAccount.signIn.cancel',
  'loftAccount.signOut': 'orcaAccount.signOut',
  'loftAccount.selectOrg': 'orcaAccount.selectOrg',
  'loftAccount.subscribe': 'orcaAccount.subscribe',
  'loftAccount.unsubscribe': 'orcaAccount.unsubscribe',
  'skills.planBundledLoft': 'skills.planBundledOrca',
  'skills.executeBundledLoft': 'skills.executeBundledOrca',
  'skills.autoUpdateBundledLoft': 'skills.autoUpdateBundledOrca',
  'workspaceCleanup.oldLoftChats': 'workspaceCleanup.oldOrcaChats',
  'workspaceCleanup.deleteOldLoftChats': 'workspaceCleanup.deleteOldOrcaChats',
  'workspaceCleanup.loftChatHistoryDiskUsage': 'workspaceCleanup.orcaChatHistoryDiskUsage'
}
/** Capabilities a 1.7.x server advertises in status.get, and the CLI caller capability a 1.7.x CLI sends. */
export const LEGACY_WIRE_CAPABILITIES: Readonly<Record<string, string>> = {
  'loftd.terminal-census.v1': 'orcad.terminal-census.v1',
  'loftd.managed-stop-fence.v1': 'orcad.managed-stop-fence.v1',
  'loftd.migration-catalog.v1': 'orcad.migration-catalog.v1',
  'loftd.migration-catalog-abort-by-reference.v1': 'orcad.migration-catalog-abort-by-reference.v1',
  'loftd.migration-source.local-wsl.v1': 'orcad.migration-source.local-wsl.v1',
  'loftd.migration-blob.v1': 'orcad.migration-blob.v1',
  'loftd.migration-blob.terminal-restore-hints.v1':
    'orcad.migration-blob.terminal-restore-hints.v1',
  'loftd.migration-blob.shell-history.v1': 'orcad.migration-blob.shell-history.v1',
  'loftd.migration-blob.agent-session-records.v1': 'orcad.migration-blob.agent-session-records.v1',
  'loftd.migration-blob.terminal-history.v1': 'orcad.migration-blob.terminal-history.v1',
  'loftd.migration-blob.automation-run-history.v1':
    'orcad.migration-blob.automation-run-history.v1',
  'loftd.stale-lock-reclaim.v1': 'orcad.stale-lock-reclaim.v1',
  'loftd.peer-desktops.v1': 'orcad.peer-desktops.v1',
  'loftd.idle-passive-clients.v1': 'orcad.idle-passive-clients.v1',
  'loftd.idle-passive-control.v1': 'orcad.idle-passive-control.v1',
  'loft-account.server-sign-in.v1': 'orca-account.server-sign-in.v1',
  'loft-account.server-sign-in.approve-in-browser.v1':
    'orca-account.server-sign-in.approve-in-browser.v1',
  'skills.bundled-loft.v1': 'skills.bundled-orca.v1',
  'skills.bundled-loft-renames.v1': 'skills.bundled-orca-renames.v1',
  'skills.bundled-loft-auto-update.v1': 'skills.bundled-orca-auto-update.v1',
  'caller.loft-cli.v1': 'caller.orca-cli.v1'
}
/** Error and refusal codes a 1.7.x server, CLI or host script sends (`orcad_migration_*`, `orcad_rollback_*`, …). */
export const LEGACY_WIRE_LOFTD_CODE_PREFIX = 'orcad_'
/** `type` of the readiness line a 1.7.x server prints on stdout. */
export const LEGACY_WIRE_SERVER_READY_TYPE = 'orca_server_ready'
/** IPC between a serve supervisor and its update child, either of which may be 1.7.x. */
export const LEGACY_WIRE_SERVE_READY_MESSAGE = 'orca:serve-ready'
export const LEGACY_WIRE_SERVE_SUPERVISOR_MESSAGE = 'orca:serve-supervisor'
/** argv flag a 1.7.x runtime binary (a host's installed slot, a user's CLI launcher) dispatches on. */
export const LEGACY_WIRE_INTERNAL_CHILD_FLAG = '--orca-internal-child'
/** Ready line of a WSL browser network relay a 1.7.x desktop deployed. */
export const LEGACY_WIRE_BROWSER_NETWORK_RELAY_SENTINEL = 'ORCA-BROWSER-NETWORK-RELAY v2 READY\n'

// --- Wire markers between processes of different builds (M11a) ------------------------------------
// A 1.8.0 receiver accepts both spellings. A sender uses the old one only where the receiver can be
// a 1.7.x build or upstream bytes (see each constant's note); remove with the aliases in 1.9.0.
/** one-shot argv flags of a loftd binary a 1.7.x desktop, host script or packaging smoke test starts. */
export const LEGACY_LOFTD_ARGS_FLAG = '--orcad-args'
/** Launch report line a 1.7.x loftd launcher prints and a 1.7.x desktop reads. */
export const LEGACY_LOFTD_LAUNCH_REPORT_MARKER = 'ORCA_ORCAD_LAUNCH'
export const LEGACY_LOFTD_NATIVE_PREFLIGHT_FLAG = '--orcad-native-preflight'
export const LEGACY_LOFTD_PROFILE_PREFLIGHT_FLAG = '--orcad-profile-state-preflight'
export const LEGACY_LOFTD_STARTUP_PREFLIGHT_FLAG = '--orcad-startup-preflight'
export const LEGACY_LOFTD_SMOKE_LOAD_CHECK_FLAG = '--orcad-smoke-load-check'
export const LEGACY_LOFTD_STRUCTURED_PROVIDER_LOAD_CHECK_FLAG =
  '--orcad-structured-provider-load-check'
/** Lines an installed 1.7.x loftd slot's stdio bridge prints, and the old binary mirror keeps printing. */
export const LEGACY_STDIO_BRIDGE_READY = 'ORCA-STDIO-BRIDGE READY'
export const LEGACY_STDIO_BRIDGE_REFUSED = 'ORCA-STDIO-BRIDGE REFUSED'
export const LEGACY_STDIO_BRIDGE_NO_NODE = 'ORCA-STDIO-BRIDGE NO_NODE'

/** OSC `777;<name>` (and `7503;<name>`) markers a shell, a WSL guest or an agent extension of a 1.7.x build prints or reads. */
export const LEGACY_OSC_SHELL_READY_NAME = 'orca-shell-ready'
export const LEGACY_OSC_SHELL_START_NAME = 'orca-shell-start:'
export const LEGACY_OSC_SHELL_EXIT_NAME = 'orca-shell-exit:'
export const LEGACY_OSC_WSL_ROOT_NAME = 'orca-wsl-root:'
export const LEGACY_OSC_PLAN_REVIEW_NAME = 'orca-plan-review;'

/** Lines a 1.7.x desktop wrote into a Codex relay's buffer or a structured-session journal. */
export const LEGACY_CODEX_RELAY_ITEM_CUT = 'orca/relayItemCut'
export const LEGACY_CODEX_RELAY_CONTINUATION_RETIRED = 'orca/relayContinuationRetired'

/** Prefix of the HTTP headers (`x-orca-agent-hook-token`, `…-meta`, `…-pane-key`, `x-orca-tool-hooks`, …) that hook scripts and agent plugins a 1.7.x build installed send to the hook listener. */
export const LEGACY_AGENT_HOOK_HEADER_PREFIX = 'x-orca-'

// --- Property keys 1.8.0 renamed (C3 code rename, M7) --------------------------------------------
// Keyed by the 1.8.0 name. See src/main/legacy-migration/property-keys-step.ts and
// src/shared/remote-runtime/protocol/loft-wire-names.ts.
/** Profile state domains (profile-state.db `profile_state_documents.domain`) a 1.7.x build wrote. */
export const LEGACY_PROFILE_STATE_DOMAINS: Readonly<Record<string, string>> = {
  loftdMigrationImportReceipts: 'orcadMigrationImportReceipts',
  loftdMigrationEvictedReceipts: 'orcadMigrationEvictedReceipts',
  loftdMigrationStagedCatalogs: 'orcadMigrationStagedCatalogs'
}
/** Keys inside stored records: profile state, the environment files, task folder records, journals. */
export const LEGACY_PERSISTED_PROPERTY_KEYS: Readonly<Record<string, string>> = {
  loftdDeployment: 'orcadDeployment',
  loftdMigratedAt: 'orcadMigratedAt',
  loftdProvisioning: 'orcadProvisioning',
  loftdFence: 'orcadFence',
  loftMajor: 'orcaMajor',
  loftdRetained: 'orcadRetained',
  branchCreatedByLoft: 'branchCreatedByOrca',
  loftStop: 'orcaStop',
  loftdVersion: 'orcadVersion'
}
/** Keys in RPC params and results between a 1.8.0 desktop or CLI and a 1.7.x server. */
export const LEGACY_WIRE_PROPERTY_KEYS: Readonly<Record<string, string>> = {
  loftSessionId: 'orcaSessionId',
  loftSessionIds: 'orcaSessionIds',
  loftStop: 'orcaStop',
  loftNotice: 'orcaNotice',
  loftOwned: 'orcaOwned',
  loftChange: 'orcaChange',
  loftHome: 'orcaHome',
  loftVersion: 'orcaVersion',
  loftCodexHome: 'orcaCodexHome',
  loftdDeployment: 'orcadDeployment',
  usesLoftDefaultModel: 'usesOrcaDefaultModel'
}
/** Plugin catalog release keys: catalogs and their cached snapshots written for 1.7.x. */
export const LEGACY_PLUGIN_CATALOG_PROPERTY_KEYS: Readonly<Record<string, string>> = {
  minimumLoft: 'minimumOrca'
}

// --- Env names (M7b) -------------------------------------------------------------------------------
/** Status plugins 1.7.0 wrote into OpenCode's config read only this prefix; it identifies them. */
export const LEGACY_AGENT_HOOK_ENV_PREFIX = 'ORCA_AGENT_HOOK_'
// Env names the Windows CLI launcher and generated .cmd hook scripts read after the AGENT_LOFT_* name,
// until 1.9.0 (new name -> old name). Panes that survive the daemon handover may carry only these.
export const LEGACY_WINDOWS_PACKAGED_CLI_LAUNCHER_ENV = 'ORCA_WINDOWS_PACKAGED_CLI_LAUNCHER'
export const LEGACY_WINDOWS_HOOK_ENV_NAMES: Readonly<Record<string, string>> = {
  AGENT_LOFT_AGENT_HOOKS_DISABLED: 'ORCA_AGENT_HOOKS_DISABLED',
  AGENT_LOFT_AGENT_HOOK_PORT: `${LEGACY_AGENT_HOOK_ENV_PREFIX}PORT`,
  AGENT_LOFT_AGENT_HOOK_TOKEN: `${LEGACY_AGENT_HOOK_ENV_PREFIX}TOKEN`,
  AGENT_LOFT_AGENT_HOOK_ENV: `${LEGACY_AGENT_HOOK_ENV_PREFIX}ENV`,
  AGENT_LOFT_AGENT_HOOK_VERSION: `${LEGACY_AGENT_HOOK_ENV_PREFIX}VERSION`,
  AGENT_LOFT_AGENT_HOOK_ENDPOINT: `${LEGACY_AGENT_HOOK_ENV_PREFIX}ENDPOINT`,
  AGENT_LOFT_AGENT_HOOK_NODE: `${LEGACY_AGENT_HOOK_ENV_PREFIX}NODE`,
  AGENT_LOFT_PANE_KEY: 'ORCA_PANE_KEY',
  AGENT_LOFT_AGENT_PANE: 'ORCA_AGENT_PANE',
  AGENT_LOFT_TAB_ID: 'ORCA_TAB_ID',
  AGENT_LOFT_WORKTREE_ID: 'ORCA_WORKTREE_ID',
  AGENT_LOFT_AGENT_LAUNCH_TOKEN: 'ORCA_AGENT_LAUNCH_TOKEN',
  AGENT_LOFT_AGENT_LAUNCH: 'ORCA_AGENT_LAUNCH'
}

/** Hook env names and command pieces 1.7.1 wrote into agent configs; read and matched only, never written. */
export const LEGACY_HOOK_ASYNC_ENV = 'ORCA_HOOK_ASYNC'
export const LEGACY_HOOK_AGENT_PID_ENV = 'ORCA_HOOK_AGENT_PID'
export const LEGACY_POSIX_HOOK_ASYNC_FLAG = `export ${LEGACY_HOOK_ASYNC_ENV}=1; `
export const LEGACY_HOOK_PARENT_CAPTURE = `${LEGACY_HOOK_AGENT_PID_ENV}="\${PPID:-}"; export ${LEGACY_HOOK_AGENT_PID_ENV}; `

// --- Env names read from panes started by 1.7.x; remove in 1.9.0 ---------------------------------
/** The prefix 1.7.x gave its env names; 1.8.0 uses `AGENT_LOFT_` + the same rest. */
export const LEGACY_ENV_PREFIX = 'ORCA_'
/**
 * A 1.7.0 pane carries only these; hook scripts, status plugins and the CLI started in a pane that
 * survived the daemon handover read them after the new name (new name -> old name).
 */
export const LEGACY_PANE_ENV_NAMES: Readonly<Record<string, string>> = {
  AGENT_LOFT_AGENT_HOOK_PORT: 'ORCA_AGENT_HOOK_PORT',
  AGENT_LOFT_AGENT_HOOK_TOKEN: 'ORCA_AGENT_HOOK_TOKEN',
  AGENT_LOFT_AGENT_HOOK_ENV: 'ORCA_AGENT_HOOK_ENV',
  AGENT_LOFT_AGENT_HOOK_VERSION: 'ORCA_AGENT_HOOK_VERSION',
  AGENT_LOFT_AGENT_HOOK_ENDPOINT: 'ORCA_AGENT_HOOK_ENDPOINT',
  AGENT_LOFT_AGENT_HOOK_TRANSPORT: 'ORCA_AGENT_HOOK_TRANSPORT',
  AGENT_LOFT_AGENT_HOOK_OPENCODE_TUI: 'ORCA_AGENT_HOOK_OPENCODE_TUI',
  AGENT_LOFT_AGENT_HOOK_CURL_CONFIG: 'ORCA_AGENT_HOOK_CURL_CONFIG',
  AGENT_LOFT_AGENT_HOOK_ROOT: 'ORCA_AGENT_HOOK_ROOT',
  AGENT_LOFT_PANE_KEY: 'ORCA_PANE_KEY',
  AGENT_LOFT_TAB_ID: 'ORCA_TAB_ID',
  AGENT_LOFT_WORKTREE_ID: 'ORCA_WORKTREE_ID',
  AGENT_LOFT_WORKSPACE_ID: 'ORCA_WORKSPACE_ID',
  AGENT_LOFT_TERMINAL_HANDLE: 'ORCA_TERMINAL_HANDLE',
  AGENT_LOFT_AGENT_LAUNCH_TOKEN: 'ORCA_AGENT_LAUNCH_TOKEN',
  AGENT_LOFT_AGENT_PANE: 'ORCA_AGENT_PANE',
  AGENT_LOFT_AGENT_LAUNCH: 'ORCA_AGENT_LAUNCH',
  AGENT_LOFT_USER_DATA_PATH: 'ORCA_USER_DATA_PATH',
  AGENT_LOFT_STRUCTURED_SESSION: 'ORCA_STRUCTURED_SESSION',
  AGENT_LOFT_CLI_COMMAND: 'ORCA_CLI_COMMAND',
  AGENT_LOFT_CLI_BIN_DIR: 'ORCA_CLI_BIN_DIR',
  AGENT_LOFT_REMOTE_CLI_BIN_DIR: 'ORCA_REMOTE_CLI_BIN_DIR',
  AGENT_LOFT_WSL_CLI_DIR: 'ORCA_WSL_CLI_DIR',
  AGENT_LOFT_OPENCODE_CONFIG_DIR: 'ORCA_OPENCODE_CONFIG_DIR',
  AGENT_LOFT_OPENCODE_PLUGIN_API: 'ORCA_OPENCODE_PLUGIN_API',
  AGENT_LOFT_CODEX_HOME: 'ORCA_CODEX_HOME',
  AGENT_LOFT_CLAUDE_CONFIG_DIR: 'ORCA_CLAUDE_CONFIG_DIR',
  AGENT_LOFT_PI_SOURCE_AGENT_DIR: 'ORCA_PI_SOURCE_AGENT_DIR',
  AGENT_LOFT_OMP_SOURCE_AGENT_DIR: 'ORCA_OMP_SOURCE_AGENT_DIR',
  AGENT_LOFT_ATTRIBUTION_SHIM_DIR: 'ORCA_ATTRIBUTION_SHIM_DIR',
  AGENT_LOFT_REAL_GIT: 'ORCA_REAL_GIT',
  AGENT_LOFT_REAL_GH: 'ORCA_REAL_GH',
  AGENT_LOFT_GIT_COMMIT_TRAILER: 'ORCA_GIT_COMMIT_TRAILER',
  AGENT_LOFT_GH_PR_FOOTER: 'ORCA_GH_PR_FOOTER',
  AGENT_LOFT_GH_ISSUE_FOOTER: 'ORCA_GH_ISSUE_FOOTER',
  AGENT_LOFT_SHELL_READY_ROOT: 'ORCA_SHELL_READY_ROOT',
  AGENT_LOFT_ORIG_ZDOTDIR: 'ORCA_ORIG_ZDOTDIR',
  AGENT_LOFT_HISTFILE: 'ORCA_HISTFILE'
}
/** Windows: names #49's list leaves out that orca-agent-hook.exe and the CLI launcher read or set. */
export const LEGACY_WINDOWS_HELPER_ENV_NAMES: Readonly<Record<string, string>> = {
  AGENT_LOFT_AGENT_HOOK_CURL_CONFIG: 'ORCA_AGENT_HOOK_CURL_CONFIG',
  AGENT_LOFT_ANTIGRAVITY_EVENT: 'ORCA_ANTIGRAVITY_EVENT',
  AGENT_LOFT_BACKGROUND_LAUNCH: 'ORCA_BACKGROUND_LAUNCH',
  AGENT_LOFT_CLI_APP_ROOT: 'ORCA_CLI_APP_ROOT',
  AGENT_LOFT_CLI_COMMAND: 'ORCA_CLI_COMMAND',
  AGENT_LOFT_DISABLE_BUN_AOT_RUNTIME: 'ORCA_DISABLE_BUN_AOT_RUNTIME',
  AGENT_LOFT_NODE_OPTIONS: 'ORCA_NODE_OPTIONS',
  AGENT_LOFT_NODE_REPL_EXTERNAL_MODULE: 'ORCA_NODE_REPL_EXTERNAL_MODULE',
  AGENT_LOFT_USER_DATA_PATH: 'ORCA_USER_DATA_PATH'
}
/** A 1.8.0 serve supervisor may start a runtime slot installed by 1.7.x, which reads only these. */
export const LEGACY_SERVE_RUNTIME_ENV_NAMES: Readonly<Record<string, string>> = {
  AGENT_LOFT_USER_DATA: 'ORCA_USER_DATA',
  AGENT_LOFT_VERSION: 'ORCA_VERSION',
  AGENT_LOFT_SPEECH_RECOGNIZER_DIR: 'ORCA_SPEECH_RECOGNIZER_DIR',
  AGENT_LOFT_SERVE_APPIMAGE: 'ORCA_SERVE_APPIMAGE',
  AGENT_LOFT_SERVE_SUPERVISED: 'ORCA_SERVE_SUPERVISED',
  AGENT_LOFT_SERVE_SUPERVISOR_IPC: 'ORCA_SERVE_SUPERVISOR_IPC',
  AGENT_LOFT_SERVE_CANDIDATE_TXN: 'ORCA_SERVE_CANDIDATE_TXN',
  AGENT_LOFT_OS_CA_POLICY_SET: 'ORCA_OS_CA_POLICY_SET'
}
/** A 1.8.0 client may launch a 1.7.x managed server, which reads only these (1.7.1 reads the AGENT_LOFT_-prefixed ORCAD spellings too, but not the LOFTD ones). */
export const LEGACY_LOFTD_LAUNCH_ENV_NAMES: Readonly<Record<string, string>> = {
  AGENT_LOFT_USER_DATA: 'ORCA_USER_DATA',
  AGENT_LOFT_LOFTD_MANAGED_ACTIVATION_ROOT: 'ORCA_ORCAD_MANAGED_ACTIVATION_ROOT',
  AGENT_LOFT_LOFTD_IDLE_TIMEOUT_MS: 'ORCA_ORCAD_IDLE_TIMEOUT_MS',
  AGENT_LOFT_E2E_LOFTD_IDLE_TIMEOUT_MS: 'ORCA_E2E_ORCAD_IDLE_TIMEOUT_MS',
  AGENT_LOFT_WSL_LOFTD_HOST: 'ORCA_WSL_ORCAD_HOST',
  AGENT_LOFT_WSL_DISTRO_GUID: 'ORCA_WSL_DISTRO_GUID'
}
/** A surviving 1.7.x terminal daemon decides what to unset by these names in `envToDelete` (new name -> old name). */
export const LEGACY_ENV_DELETION_NAMES: Readonly<Record<string, string>> = {
  AGENT_LOFT_OPENCODE_SOURCE_CONFIG_DIR: 'ORCA_OPENCODE_SOURCE_CONFIG_DIR',
  AGENT_LOFT_CODEX_ISOLATE: 'ORCA_CODEX_ISOLATE'
}
/** Request property marking browser-pane UI calls; a 1.7.x server reads only this key and a 1.7.x client sends only it. */
export const LEGACY_RUNTIME_RPC_FEATURE_INTERACTION_SOURCE_KEY = '__orcaFeatureInteractionSource'
/** Marks the headless browser helper (an Electron serve process); an installed 1.7.x app reads either of these, not the 1.8.0 name. */
export const LEGACY_LOFTD_SIDECAR_ENV_NAMES: readonly string[] = [
  'AGENT_LOFT_ORCAD_SIDECAR',
  'ORCA_ORCAD_SIDECAR'
]
/** Names a host that shares a home with another or is a clone (1.7.1 told users to set it in their login env). */
export const LEGACY_MACHINE_NAME_ENV = 'ORCA_MACHINE_NAME'
/** Hides test windows; agents and scripts written for 1.7.x checkouts still set it. */
export const LEGACY_BACKGROUND_LAUNCH_ENV = 'ORCA_BACKGROUND_LAUNCH'
/** The Windows target recorded in WSL CLI launchers that 1.7.x installed (`# <name>_B64=` and `<name>=`). */
export const LEGACY_WSL_LAUNCHER_TARGET_VAR = 'ORCA_WIN_LAUNCHER'

// --- Git refs and commit text written into users' repositories (checkpoints stay written under these until 1.9.0; review refs moved)
/** Prefix of chat checkpoint refs (`<prefix>/<scope>/turn-<hash>`). */
export const LEGACY_CHECKPOINT_REFS_PREFIX = 'refs/orca/checkpoints'
/** First words of a checkpoint commit subject. */
export const LEGACY_CHECKPOINT_MESSAGE_PREFIX = 'orca checkpoint ref='
/** Trailer recording the LFS filters in force when a checkpoint was captured. */
export const LEGACY_CHECKPOINT_LFS_FILTERS_TRAILER = 'Orca-Checkpoint-Lfs-Filters: '
/** Parent of the review-head tracking refs (`pull/…`, `merge-requests/…`) and the rebase scratch refs. */
export const LEGACY_REVIEW_REFS_ROOT = 'refs/orca'

// --- Managed policy (MDM) locations that administrators may still have deployed ---------------------
export const LEGACY_WINDOWS_MANAGED_POLICY_REG_KEY = 'HKLM\\SOFTWARE\\Policies\\StablyAI\\Orca'
export const LEGACY_LINUX_MANAGED_POLICY_PATH = '/etc/orca/managed-policy.json'

// --- Instruction text written into users' repositories and folders ----------------------------------
/** Name inside the `<!-- <name>:begin -->` / `<!-- <name>:end -->` lines that fence Agent Loft's block in a file the user wrote. */
export const LEGACY_CONTEXT_BLOCK_NAME = 'orca'
/** First words of the line that marks a whole instructions file as Agent Loft's (`<prefix><agent> chats in this folder; edits are replaced. -->`). */
export const LEGACY_CONTEXT_FILE_HEADER_PREFIX = '<!-- Orca writes this file for '

// --- Local bundle names (1.8.0) ---------------------------------------------------------------------
/** Cache of materialized server slots in the profile folder (`<folder>/<name>/<target>/<slot>`). */
export const LEGACY_ARTIFACT_CACHE_DIR = 'orcad-artifacts'
/** Folder (and `<name>.json` manifest) of the bundled server template in the pinned upstream runtime. */
export const LEGACY_SERVER_TEMPLATE_DIR = 'orcad-template'

/** Non-matching relay request method kept as the launch-note keep anchor so a relay a 1.7.x desktop left running keeps an equal keep spec. */
export const LEGACY_CODEX_LAUNCH_NOTE_KEEP_ANCHOR = 'orca/launch-note'
/** Prefix of the fish `fish_history` session (`<prefix><worktree hash>`) a 1.7.x build named its history files by. */
export const LEGACY_FISH_HISTORY_SESSION_PREFIX = 'orca_'
/** File prefix of the global Codex rules a 1.7.x build copied into a managed home. */
export const LEGACY_CODEX_GLOBAL_RULE_COPY_PREFIX = '_orca-global-'
/** Pi extension files a 1.7.x build wrote into the profile; a 1.8.0 launch deletes them. */
export const LEGACY_PI_BOT_TOOLS_EXTENSION_FILE = 'orca-bot-tools.ts'
export const LEGACY_PI_BACKGROUND_WORK_BRIDGE_FILE = 'orca-background-work.ts'
/** Folder under the git dir where a 1.7.x build wrote `setup-runner.{sh,cmd}`. */
export const LEGACY_SETUP_RUNNER_DIR = 'orca'
/** Marker comments 1.7.x wrote into a Codex config.toml; 1.8.0 still reads and strips them. */
export const LEGACY_CODEX_GUEST_CARRY_FORWARD_MARKER =
  '# orca: tab edit kept from before the update'
export const LEGACY_CODEX_DAEMON_OVERRIDE_MARKER =
  '# orca: CODEX_HOME too long for the daemon socket'
export const LEGACY_CODEX_SHARED_SQLITE_HOME_MARKER = '# orca: Codex history shared across accounts'
/** Worker shim a 1.7.x build wrote into an extension copy; 1.8.0 replaces it. */
export const LEGACY_BROWSER_EXTENSION_WORKER_SHIM_FILE = 'orca-extension-api.js'
/** Folder 1.7.x Linux terminals pinned launcher files in; kept for panes that survive a handover. */
export const LEGACY_LINUX_CLI_SHIM_DIR = 'linux-orca-cli-shim'
/** Content script a 1.7.x build wrote into an extension copy; 1.8.0 replaces it. */
export const LEGACY_BROWSER_EXTENSION_CONTENT_SCRIPT_FILE = 'orca-content-script-api.js'
/** A classic worker's own script, moved aside by a 1.7.x build's wrapper. */
export const LEGACY_BROWSER_EXTENSION_ORIGINAL_WORKER_FILE = 'orca-original-worker.js'

/** First bytes of the classic worker wrapper a 1.7.x build wrote over an extension's declared worker. */
export const LEGACY_BROWSER_EXTENSION_WORKER_WRAPPER_HEADER = '// Written by Orca:'

/** Scheme of the pasted-text token a 1.7.x build saved in chat drafts. */
export const LEGACY_PASTED_TEXT_SCHEME = 'orca-paste'
/** Marker a 1.7.x build saved in Slack mention links and transcripts. */
export const LEGACY_SLACK_MENTION_HREF = 'orca-mention:'
/** Owner name a 1.7.x build put in its `# <owner>: ...` comments in Codex config.toml. */
export const LEGACY_CODEX_CONFIG_MARKER_OWNER = 'orca'
