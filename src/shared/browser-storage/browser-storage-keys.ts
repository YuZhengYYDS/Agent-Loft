// localStorage and sessionStorage keys of the app's own pages (desktop windows and the web client).
// 1.7.x used the frozen names in src/shared/legacy/ (section 5); src/renderer/src/legacy-migration/
// moves them to these on startup.

export const STORAGE_AGENT_CLI_UPDATE_CARD_V1 = 'loft.agentCliUpdateCard.v1'
export const STORAGE_AI_VAULT_TERMINAL_SESSION_NAMES_V1 = 'loft.aiVault.terminalSessionNames.v1'
export const STORAGE_AI_VAULT_VIEW_OPTIONS_V1 = 'loft.aiVault.viewOptions.v1'
export const STORAGE_BOTS_IMPORT_NUDGE_DISMISSED = 'loft.bots.import-nudge-dismissed'
export const STORAGE_BOTS_PANEL_CLOSED = 'loft.bots.panelClosed'
export const STORAGE_BOTS_PANEL_FOLDS = 'loft.bots.panelFolds'
export const STORAGE_BROWSER_ANNOTATE_PALETTE_POSITION = 'loft.browser.annotate-palette-position'
export const STORAGE_BROWSER_ANNOTATE_PALETTE_POSITION_V2 =
  'loft.browser.annotate-palette-position-v2'
export const STORAGE_BROWSER_COOKIE_IMPORT_LAST_USED_SOURCE =
  'loft.browser.cookieImport.lastUsedSource'
export const STORAGE_BROWSER_COOKIE_IMPORT_ONLY_PAGE_SITE = 'loft.browser.cookieImport.onlyPageSite'
export const STORAGE_BROWSER_MARKUP_DRAW_HINT_SEEN = 'loft.browser.markup-draw-hint-seen'
export const STORAGE_BROWSER_USE_ENABLED = 'loft.browserUse.enabled'
export const STORAGE_BROWSER_USE_ENABLED_MIGRATED_TO_SETTINGS =
  'loft.browserUse.enabled.migratedToSettings'
export const STORAGE_CSV_COLUMN_WIDTHS_V1 = 'loft.csv.column-widths.v1'
export const STORAGE_DESKTOP_CREATED_SERVER_TABS_V1 = 'loft.desktop-created-server-tabs.v1'
export const STORAGE_DEVELOPER_PERMISSIONS_LOCAL_NETWORK_LAST_SUCCESS_V1 =
  'loft.developer-permissions.local-network-last-success.v1'
export const STORAGE_FEATURE_WALL_COMPLETED_AGENT_STEPS_V1 =
  'loft.featureWall.completedAgentSteps.v1'
export const STORAGE_FEATURE_WALL_COMPLETED_REVIEW_STEPS_V1 =
  'loft.featureWall.completedReviewSteps.v1'
export const STORAGE_FEATURE_WALL_COMPLETED_WORKBENCH_STEPS_V1 =
  'loft.featureWall.completedWorkbenchSteps.v1'
export const STORAGE_FEATURE_WALL_COMPLETED_WORKFLOWS_V1 = 'loft.featureWall.completedWorkflows.v1'
export const STORAGE_FEATURE_WALL_VISITED_AGENT_STEPS_V1 = 'loft.featureWall.visitedAgentSteps.v1'
export const STORAGE_FEATURE_WALL_VISITED_REVIEW_STEPS_V1 = 'loft.featureWall.visitedReviewSteps.v1'
export const STORAGE_FEATURE_WALL_VISITED_WORKBENCH_STEPS_V1 =
  'loft.featureWall.visitedWorkbenchSteps.v1'
export const STORAGE_FEATURE_WALL_VISITED_WORKFLOWS_V1 = 'loft.featureWall.visitedWorkflows.v1'
export const STORAGE_FEEDBACK_DRAFT_ACROSS_UPDATE = 'loft.feedbackDraftAcrossUpdate'
export const STORAGE_GITHUB_PROJECT_COLUMN_WIDTHS = 'loft.githubProject.columnWidths'
export const STORAGE_GITHUB_PROJECT_HIDDEN_COLUMNS = 'loft.githubProject.hiddenColumns'
export const STORAGE_GITHUB_PROJECT_ROADMAP_ZOOM = 'loft.githubProject.roadmapZoom'
export const STORAGE_JIRA_BOARD_COLUMN_ORDER_V1 = 'loft.jira.board-column-order.v1'
export const STORAGE_JIRA_COPY_PROMPT_TEMPLATE_V1 = 'loft.jira.copy-prompt-template.v1'
export const STORAGE_JIRA_HAS_WORKSPACE_V1 = 'loft.jira.has-workspace.v1'
export const STORAGE_JIRA_LIST_COLUMNS_V1 = 'loft.jira.list-columns.v1'
export const STORAGE_JIRA_VIEW_MODE_V1 = 'loft.jira.view-mode.v1'
export const STORAGE_LINEAR_ISSUE_VIEW_V1 = 'loft.linear.issue-view.v1'
export const STORAGE_LINEAR_TICKETS_SKILL_SETUP_DISMISSED = 'loft.linearTicketsSkill.setupDismissed'
export const STORAGE_MAIN_PANE_RESUME_BANNERS_SHOWN = 'loft.mainPaneResumeBannersShown'
export const STORAGE_MERMAID_DIAGRAM_SIZES = 'loft.mermaid.diagramSizes'
export const STORAGE_MERMAID_PELE_DIAGRAM_SIZES = 'loft.mermaid.peleDiagramSizes'
export const STORAGE_MOBILE_SIDEBAR_ONBOARDING_DISMISSED =
  'loft.mobile.sidebar-onboarding-dismissed'
export const STORAGE_NATIVE_CHAT_RECENT_MENTIONS = 'loft.nativeChat.recentMentions'
export const STORAGE_NOTEBOOK_PYTHON_ENVIRONMENTS = 'loft.notebookPythonEnvironments'
export const STORAGE_ORCHESTRATION_ENABLED = 'loft.orchestration.enabled'
export const STORAGE_ORCHESTRATION_SETUP_DISMISSED = 'loft.orchestration.setupDismissed'
export const STORAGE_PDF_SCALE_PREFERENCES_V1 = 'loft.pdf.scale-preferences.v1'
export const STORAGE_PERF_NOTICES_V1 = 'loft.perfNotices.v1'
export const STORAGE_PLUGIN_APP_THEME_LAST_APPLIED = 'loft.pluginAppTheme.lastApplied'
export const STORAGE_PREVIEW_LINK_ROUTING_PREFERENCE_DIALOG =
  'loft.previewLinkRoutingPreferenceDialog'
export const STORAGE_QUICK_OPEN_HISTORY_V1 = 'loft.quick-open-history.v1'
export const STORAGE_SETUP_GUIDE_TELEMETRY_COMPLETED_STEPS_V1 =
  'loft.setupGuideTelemetryCompletedSteps.v1'
export const STORAGE_SEVERED_TERMINAL_DAEMON_BANNER_DISMISSED =
  'loft.severedTerminalDaemonBanner.dismissed'
export const STORAGE_TERMINAL_PANE_SPLIT_TELEMETRY_V1 = 'loft.terminalPaneSplitTelemetry.v1'
export const STORAGE_WEB_APP_RAIL_DEFAULTS_COHORT_V1 = 'loft.web.appRailDefaultsCohort.v1'
export const STORAGE_WEB_DEFAULTS_COHORT_V1 = 'loft.web.defaultsCohort.v1'
export const STORAGE_WEB_E2EE_V2_HOSTS_V1 = 'loft.web.e2eeV2Hosts.v1'
export const STORAGE_WEB_GITHUB_CACHE_V1 = 'loft.web.githubCache.v1'
export const STORAGE_WEB_KEYBINDINGS_V1 = 'loft.web.keybindings.v1'
export const STORAGE_WEB_NON_MAC_SEARCH_KEYBINDING_SEED_V1 =
  'loft.web.nonMacSearchKeybindingSeed.v1'
export const STORAGE_WEB_ONBOARDING_V1 = 'loft.web.onboarding.v1'
export const STORAGE_WEB_PENDING_EXPLORER_ROOTS_V1 = 'loft.web.pendingExplorerRoots.v1'
export const STORAGE_WEB_RUNTIME_ENVIRONMENT_V1 = 'loft.web.runtimeEnvironment.v1'
export const STORAGE_WEB_SEARCH_KEYBINDING_SEED_V1 = 'loft.web.searchKeybindingSeed.v1'
export const STORAGE_WEB_SETTINGS_V1 = 'loft.web.settings.v1'
export const STORAGE_WEB_UI_V1 = 'loft.web.ui.v1'
export const STORAGE_WEB_WORKSPACE_SESSION_V1 = 'loft.web.workspaceSession.v1'
export const STORAGE_WORKSPACE_BOARD_MOVED_HINT_SEEN_V1 = 'loft.workspaceBoardMovedHintSeen.v1'
export const STORAGE_WORKSPACE_CLEANUP_UNSAVED_EDITOR_REPORTER_ID =
  'loft.workspaceCleanup.unsavedEditorReporterId'
export const STORAGE_WSL_DRIVE_UNC_RENDERER_REWRITES_V1 = 'loft.wsl-drive-unc.renderer-rewrites.v1'
export const STORAGE_WSL_MOVE_RENDERER_REWRITES_V1 = 'loft.wsl-move.renderer-rewrites.v1'
export const STORAGE_LAZY_CHUNK_RELOAD_ATTEMPTED = 'loft:lazy-chunk-reload-attempted'
export const STORAGE_LAZY_CHUNK_RESTART_ATTEMPTED = 'loft:lazy-chunk-restart-attempted'
export const STORAGE_NATIVE_CHAT_COMPOSER_DRAFT_JOURNAL_V1 =
  'loft:nativeChatComposerDraftJournal:v1'
export const STORAGE_PR_COMMENT_PRESENTATION = 'loft:pr-comment-presentation'
export const STORAGE_RENDER_DESYNC_SENTINEL = 'loft:render-desync-sentinel'
export const STORAGE_STRUCTURED_AGENT_LAUNCH_CANCELLED_SESSIONS_V1 =
  'loft:structuredAgentLaunchCancelledSessions:v1'
export const STORAGE_STRUCTURED_AGENT_LAUNCHES_V1 = 'loft:structuredAgentLaunches:v1'
export const STORAGE_TERMINAL_STARTUP_TIMING = 'loft:terminal-startup-timing'
export const STORAGE_DEBUG_SHOW_SIGNOUT_CARD = 'loft-debug-show-signout-card'
export const STORAGE_FLOATING_TERMINAL_PANEL_BOUNDS_V1 = 'loft-floating-terminal-panel-bounds-v1'
export const STORAGE_FLOATING_TERMINAL_PANEL_VIEW_STATE_V1 =
  'loft-floating-terminal-panel-view-state-v1'
export const STORAGE_FLOATING_TERMINAL_TRIGGER_POSITION_V2 =
  'loft-floating-terminal-trigger-position-v2'
export const NATIVE_CHAT_DRAFT_KEY_PREFIX = 'loft:nativeChatComposerDraft:v1:'
export const STRUCTURED_SESSION_OUTBOX_KEY_PREFIX = 'loft:desktopStructuredAgentSessionOutbox:v1:'
export const PAIRED_HOST_LIST_KEY_PREFIX = 'loft.bots.pairedHostList.v2:'
export const PREFLIGHT_BANNER_KEY_PREFIX = 'loft.preflightBanner.dismissed.'
export const TERMINAL_SHORTCUT_NOTICE_KEY_PREFIX = 'loft.terminalShortcutCapturedNotice.'
export const CONNECTOR_RETURN_KEY_PREFIX = 'loft.bots.connectorReturn.v1.'
export const COPY_CONTEXT_HINT_KEY_PREFIX = 'loft.copy-context-hint.'

// IndexedDB databases; 1.7.x names are frozen too and src/renderer/src/legacy-migration/ copies them.
export const INDEXEDDB_NATIVE_CHAT_COMPOSER_DRAFTS = 'loft-native-chat-composer-drafts'
export const INDEXEDDB_AI_VAULT_SESSION_LISTS = 'loft-ai-vault-session-lists'
export const INDEXEDDB_WEB_DEVICE_KEYS = 'loft-web-device-keys'
