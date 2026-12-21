import { removalKeys } from '../../../../shared/loft-env'
import { AGENT_LOFT_AGENT_SESSION_ID_ENV } from '../../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { CLAUDE_HOOK_PLUGIN_DIR_ENV } from '../../../../shared/agent-hook-listener/providers/claude/claude-hook-plugin'
import { LOFT_STRUCTURED_SESSION_ENV } from '../../../../shared/agent-launch/environment/structured-session-marker'
import {
  AGENT_LOFT_SCRUB_SAFE_LAUNCH_ENV,
  AGENT_LOFT_SCRUB_SAFE_PANE_ENV
} from '../../../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'

export const AGENT_HOOK_RUNTIME_ENV_KEYS = removalKeys([
  'AGENT_LOFT_AGENT_HOOK_PORT',
  'AGENT_LOFT_AGENT_HOOK_TOKEN',
  'AGENT_LOFT_AGENT_HOOK_ENV',
  'AGENT_LOFT_AGENT_HOOK_VERSION',
  'AGENT_LOFT_AGENT_HOOK_TRANSPORT',
  'AGENT_LOFT_AGENT_HOOK_ENDPOINT',
  CLAUDE_HOOK_PLUGIN_DIR_ENV,
  // Remove the reverted inherited path still present in older PTYs (#2778).
  'AGENT_LOFT_CLAUDE_AGENT_STATUS_SETTINGS'
])

export const AGENT_PANE_HOOK_ENV_KEYS = removalKeys([
  'AGENT_LOFT_PANE_KEY',
  'AGENT_LOFT_TAB_ID',
  'AGENT_LOFT_WORKTREE_ID',
  'AGENT_LOFT_AGENT_LAUNCH_TOKEN',
  AGENT_LOFT_SCRUB_SAFE_PANE_ENV,
  AGENT_LOFT_SCRUB_SAFE_LAUNCH_ENV,
  ...AGENT_HOOK_RUNTIME_ENV_KEYS
])

// Inherited structured-session IDs would make every pane claim the parent orchestration caller.
export const LOFT_AGENT_SESSION_CALLER_ENV_KEYS = removalKeys([
  AGENT_LOFT_AGENT_SESSION_ID_ENV,
  LOFT_STRUCTURED_SESSION_ENV
])
