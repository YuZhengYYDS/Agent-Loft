// Only expand keys already selected for removal. Never use this to widen forwarding lists.
export function removalKeys(keys: readonly string[]): string[] {
  return [
    ...new Set(
      keys.flatMap((key) => {
        const other = key.startsWith('ORCA_')
          ? `AGENT_LOFT_${key.slice(5)}`
          : key.startsWith('AGENT_LOFT_')
            ? `ORCA_${key.slice(11)}`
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
    const primary = `AGENT_LOFT_${suffix}`
    if (env[primary] !== undefined) {
      env[`ORCA_${suffix}`] = env[primary]
      delete env[primary]
    }
  }
}

// Upstream binaries pinned to 1.6.1 or taken from the Orca runtime read these names.
export const KEPT_ORCA_ENV: ReadonlySet<string> = new Set([
  'ORCA_COMPUTER_USE_SCK_SCREENSHOTS',
  'ORCA_COMPUTER_USE_SELF_RESPONSIBLE',
  'ORCA_PROVIDER_TREE',
  'ORCA_WATCHER_CANARY_DIR',
  'ORCA_WATCHER_CANARY_STATUS',
  // Documented for setup scripts in users' agent-loft.yaml; they get both spellings until 1.8.0.
  'ORCA_ROOT_PATH',
  'ORCA_WORKTREE_PATH',
  'ORCA_WORKSPACE_NAME'
])

export function agentLoftEnvName(name: string): string {
  return name.startsWith('ORCA_') && !KEPT_ORCA_ENV.has(name) ? `AGENT_LOFT_${name.slice(5)}` : name
}

// Generated code reads AGENT_LOFT_X first, then ORCA_X from a terminal opened before 1.7.1.
/** `${AGENT_LOFT_X:-${ORCA_X:-}}`; `last` replaces the inner `:-` (e.g. `:?missing`). */
export function posixEnvRead(name: string, last = ':-'): string {
  return `\${${agentLoftEnvName(name)}:-\${${name}${last}}}`
}

export function powerShellEnvRead(name: string): string {
  const loft = agentLoftEnvName(name)
  return `$(if ($env:${loft}) { $env:${loft} } else { $env:${name} })`
}

export function jsEnvRead(name: string): string {
  return `(process.env.${agentLoftEnvName(name)} ?? process.env.${name})`
}

/** The name a child spawned through publishAgentLoftEnv on `platform` sees, for configs that name a variable. */
export function publishedEnvName(
  name: string,
  platform: NodeJS.Platform = process.platform
): string {
  return platform === 'win32' ? name : agentLoftEnvName(name)
}

// Terminals and agents see AGENT_LOFT_* only. Windows keeps both, credentials only as ORCA_*:
// its upstream hook and CLI launcher read ORCA_*.
export function publishAgentLoftEnv(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform = process.platform
): void {
  for (const key of Object.keys(env)) {
    const name = agentLoftEnvName(key)
    if (name === key) {
      continue
    }
    if (platform === 'win32') {
      if (env[name] === undefined && !singleNames.includes(key.slice(5))) {
        env[name] = env[key]
      }
      continue
    }
    if (env[name] === undefined) {
      env[name] = env[key]
    }
    delete env[key]
  }
}

/** Internal code reads ORCA_*: a new name with a value wins, otherwise a 1.7.0 terminal's ORCA_* stays. */
export function mirrorAgentLoftEnv(env: Record<string, string | undefined>): void {
  for (const [key, value] of Object.entries(env)) {
    if (key.startsWith('AGENT_LOFT_') && value) {
      env[`ORCA_${key.slice(11)}`] = value
    }
  }
}

export function adoptAgentLoftEnv(env: Record<string, string | undefined>): void {
  mirrorAgentLoftEnv(env)
  singleCredentials(env)
}

export function withAgentLoftEnv<T extends Record<string, string | undefined>>(
  env: T,
  platform: NodeJS.Platform = process.platform
): T {
  const next = { ...env }
  publishAgentLoftEnv(next, platform)
  return next
}
