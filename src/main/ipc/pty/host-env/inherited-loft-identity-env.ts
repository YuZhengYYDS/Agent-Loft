// Who an Agent Loft child is: its terminal, pane, chat session, launch, hook channel, bot, agent team, host
// stamp and remote target. Each child gets these from the Agent Loft that starts it. A host process (the
// desktop app, Electron serve, loftd, the terminal daemon) is never such a child itself, so any copy it
// inherited names a terminal or agent of whichever Agent Loft launched it, and a child holding it could pass
// as that owner terminal.
import { removalKeys } from '../../../../shared/loft-env'
import {
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV,
  LOFT_ACP_DIRECT_MCP_AGENT_ENV,
  LOFT_AGENT_SESSION_SPAWN_TOKEN_ENV,
  AGENT_LOFT_AGENT_SESSION_TOOL_TOKEN_ENV,
  LOFT_SHARED_TOOL_PROCESS_PROVIDER_ENV,
  REMOTE_RUNTIME_SELECTOR_ENV_KEYS
} from '../../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import {
  ORCHESTRATION_COMPATIBILITY_ATTACHMENT_ENV,
  ORCHESTRATION_COMPATIBILITY_HOST_ID_ENV,
  ORCHESTRATION_COMPATIBILITY_HOST_INCARNATION_ENV,
  ORCHESTRATION_COMPATIBILITY_HOST_KIND_ENV
} from '../../../../shared/orchestration/orchestration-compatibility-evidence'
import { AGENT_PANE_HOOK_ENV_KEYS, LOFT_AGENT_SESSION_CALLER_ENV_KEYS } from './spawn-env-keys'

export { REMOTE_RUNTIME_SELECTOR_ENV_KEYS }

/** Set on an agent-teams leader pane (claude-agent-teams-service.ts). */
export const AGENT_TEAMS_TEAM_ID_ENV = 'AGENT_LOFT_AGENT_TEAMS_TEAM_ID'

export const INHERITED_LOFT_IDENTITY_ENV_KEYS = removalKeys([
  'AGENT_LOFT_TERMINAL_HANDLE',
  ...AGENT_PANE_HOOK_ENV_KEYS,
  ...LOFT_AGENT_SESSION_CALLER_ENV_KEYS,
  LOFT_AGENT_SESSION_SPAWN_TOKEN_ENV,
  AGENT_LOFT_AGENT_SESSION_TOOL_TOKEN_ENV,
  LOFT_SHARED_TOOL_PROCESS_PROVIDER_ENV,
  LOFT_ACP_DIRECT_MCP_AGENT_ENV,
  // Shared Antigravity server exports these to child shells; strip so nested providers cannot inherit them.
  'ANTIGRAVITY_CONVERSATION_ID',
  'ANTIGRAVITY_APP_DATA_DIR',
  // A pane's workspace scope (terminal-workspace-scope.ts).
  'AGENT_LOFT_WORKSPACE_ID',
  'AGENT_LOFT_PROJECT_GROUP_ID',
  'AGENT_LOFT_WORKSPACE_ROOT',
  BOT_TOOLS_TOKEN_ENV,
  MCP_TOKEN_ENV,
  ...REMOTE_RUNTIME_SELECTOR_ENV_KEYS,
  AGENT_TEAMS_TEAM_ID_ENV,
  'AGENT_LOFT_AGENT_TEAMS_TOKEN',
  'AGENT_LOFT_AGENT_TEAMS_LEADER_PANE',
  'AGENT_LOFT_AGENT_TEAMS_SHIM_DIR',
  // A WSL pane's host stamp (wsl-loft-env.ts).
  ORCHESTRATION_COMPATIBILITY_HOST_KIND_ENV,
  ORCHESTRATION_COMPATIBILITY_HOST_ID_ENV,
  ORCHESTRATION_COMPATIBILITY_HOST_INCARNATION_ENV,
  ORCHESTRATION_COMPATIBILITY_ATTACHMENT_ENV
])

/** Also a user's own override (claude-agent-teams-shim-env.ts), so dropped only beside a team's id. */
export const INHERITED_LOFT_TEAM_ENV_KEYS = removalKeys(['AGENT_LOFT_AGENT_TEAMS_SHIM_BIN'])

/** Run by each host process before it starts any child, so every spawn path starts from a clean env.
 *  The built Electron main runs the same drop from its banner (config/build-plugins). */
export function dropInheritedLoftIdentityEnv(env: NodeJS.ProcessEnv = process.env): void {
  if (env[AGENT_TEAMS_TEAM_ID_ENV]) {
    for (const key of INHERITED_LOFT_TEAM_ENV_KEYS) {
      delete env[key]
    }
  }
  for (const key of INHERITED_LOFT_IDENTITY_ENV_KEYS) {
    delete env[key]
  }
}
