// Only expand keys already selected for removal. Never use this to widen forwarding lists.
export function removalKeys(keys: readonly string[]): string[] {
  return [
    ...new Set(
      keys.flatMap((key) => {
        const other = key.startsWith('ORCA_')
          ? 'AGENT_LOFT_' + key.slice(5)
          : key.startsWith('AGENT_LOFT_')
            ? 'ORCA_' + key.slice(11)
            : key
        return [key, other]
      })
    )
  ]
}

// Only operate on a child overlay or the process's own environment. Old hooks, SSH
// companions and pinned helpers consume legacy names. Never mirror credentials.
export const singleNames = [
  'AGENT_SESSION_SPAWN_TOKEN',
  'AGENT_SESSION_TOOL_TOKEN',
  'BOT_TOOLS_TOKEN',
  'MCP_TOKEN',
  'AGENT_TEAMS_TOKEN',
  'AGENT_HOOK_TOKEN',
  'AGENT_LAUNCH_TOKEN',
  'AGENT_LAUNCH',
  'ORCHESTRATION_COMPATIBILITY_HOST_INCARNATION',
  'ORCHESTRATION_COMPATIBILITY_ATTACHMENT',
  'PAIRING_CODE',
  'REMOTE_PAIRING',
  'CLOUD_AUTH_TOKEN',
  'POSTHOG_WRITE_KEY',
  'GITEA_TOKEN',
  'BITBUCKET_API_TOKEN',
  'BITBUCKET_ACCESS_TOKEN',
  'AZURE_DEVOPS_TOKEN',
  'AZURE_DEVOPS_PAT',
  'AZURE_DEVOPS_ACCESS_TOKEN',
  'PROVIDER_SUPERVISOR_SPEC',
  'DATA_ACCOUNT_ORIGINAL_ENV',
  'MANAGED_POLICY_JSON'
]

export function singleCredentials(env: Record<string, string | undefined>): void {
  for (const suffix of singleNames) {
    const primary = 'AGENT_LOFT_' + suffix
    if (env[primary] !== undefined) {
      env['ORCA_' + suffix] = env[primary]
      delete env[primary]
    }
  }
}
