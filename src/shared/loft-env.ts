import {
  LEGACY_BACKGROUND_LAUNCH_ENV,
  LEGACY_ENV_DELETION_NAMES,
  LEGACY_ENV_PREFIX,
  LEGACY_LOFTD_LAUNCH_ENV_NAMES,
  LEGACY_PANE_ENV_NAMES,
  LEGACY_SERVE_RUNTIME_ENV_NAMES,
  LEGACY_WINDOWS_HELPER_ENV_NAMES,
  LEGACY_WINDOWS_HOOK_ENV_NAMES,
  LEGACY_WINDOWS_PACKAGED_CLI_LAUNCHER_ENV
} from './legacy/orca-persisted-names'

// Until the collaborator rebuilds orca-agent-hook.exe and the CLI launcher (#49's Windows checklist).
const LEGACY_WINDOWS_BOTH_ENV_NAMES: Readonly<Record<string, string>> = {
  ...LEGACY_WINDOWS_HOOK_ENV_NAMES,
  ...LEGACY_WINDOWS_HELPER_ENV_NAMES,
  AGENT_LOFT_WINDOWS_PACKAGED_CLI_LAUNCHER: LEGACY_WINDOWS_PACKAGED_CLI_LAUNCHER_ENV
}

// Remove in 1.9.0: the old spelling a 1.7.x pane (or, on Windows, an upstream helper) still carries.
export function legacyPaneEnvName(
  name: string,
  platform: NodeJS.Platform = process.platform
): string | undefined {
  return (
    LEGACY_PANE_ENV_NAMES[name] ??
    (platform === 'win32' ? LEGACY_WINDOWS_BOTH_ENV_NAMES[name] : undefined)
  )
}

// An env key under the 1.7.x prefix, spelled as today's name; other keys unchanged.
export function currentEnvKey(key: string): string {
  return key.toUpperCase().startsWith(LEGACY_ENV_PREFIX)
    ? `AGENT_LOFT_${key.slice(LEGACY_ENV_PREFIX.length)}`
    : key
}

// Secrets a user may still export under the 1.7.x prefix: strip both spellings, never read the old one.
export function withLegacyEnvSpelling(keys: readonly string[]): string[] {
  return keys.flatMap((key) =>
    key.startsWith('AGENT_LOFT_')
      ? [key, `${LEGACY_ENV_PREFIX}${key.slice('AGENT_LOFT_'.length)}`]
      : [key]
  )
}

// Only expand keys already selected for removal. Never use this to widen forwarding lists.
export function removalKeys(keys: readonly string[]): string[] {
  return [
    ...new Set(
      keys.flatMap((key) => {
        const legacy =
          LEGACY_PANE_ENV_NAMES[key] ??
          LEGACY_WINDOWS_BOTH_ENV_NAMES[key] ??
          LEGACY_LOFTD_LAUNCH_ENV_NAMES[key] ??
          LEGACY_ENV_DELETION_NAMES[key]
        return legacy ? [key, legacy] : [key]
      })
    )
  ]
}

// Remove in 1.9.0: a managed server this client launches may be 1.7.x, which reads only the old spelling.
export function withLegacyLoftdLaunchEnv<T extends readonly [name: string, ...rest: unknown[]]>(
  entries: readonly T[]
): T[] {
  return entries.flatMap((entry) => {
    const legacy = LEGACY_LOFTD_LAUNCH_ENV_NAMES[entry[0]]
    return legacy ? [entry, [legacy, ...entry.slice(1)] as unknown as T] : [entry]
  })
}

/** `${AGENT_LOFT_X:-}`, then a 1.7.x pane's name; `last` replaces the inner `:-` (e.g. `:?missing`). */
export function posixEnvRead(name: string, last = ':-'): string {
  const legacy = LEGACY_PANE_ENV_NAMES[name]
  return legacy ? `\${${name}:-\${${legacy}${last}}}` : `\${${name}${last}}`
}

export function powerShellEnvRead(name: string): string {
  const legacy = legacyPaneEnvName(name, 'win32')
  return legacy ? `$(if ($env:${name}) { $env:${name} } else { $env:${legacy} })` : `$env:${name}`
}

export function jsEnvRead(name: string): string {
  const legacy = LEGACY_PANE_ENV_NAMES[name]
  return legacy ? `(process.env.${name} || process.env.${legacy})` : `process.env.${name}`
}

// Windows publishes both spellings of the names upstream helpers read until they are rebuilt.
export function publishAgentLoftEnv(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform = process.platform
): void {
  if (platform !== 'win32') {
    return
  }
  for (const [name, legacy] of Object.entries(LEGACY_WINDOWS_BOTH_ENV_NAMES)) {
    if (env[name] !== undefined) {
      env[legacy] = env[name]
    }
  }
}

/** CLI and hook processes in a 1.7.x pane (and Windows launcher children) see the 1.8.0 names. */
export function adoptAgentLoftEnv(
  env: Record<string, string | undefined>,
  platform: NodeJS.Platform = process.platform
): void {
  const pairs: [string, string][] = [
    ...Object.entries(LEGACY_PANE_ENV_NAMES),
    ['AGENT_LOFT_BACKGROUND_LAUNCH', LEGACY_BACKGROUND_LAUNCH_ENV]
  ]
  if (platform === 'win32') {
    pairs.push(...Object.entries(LEGACY_WINDOWS_BOTH_ENV_NAMES))
  }
  for (const [name, legacy] of pairs) {
    if (!env[name] && env[legacy]) {
      env[name] = env[legacy]
    }
  }
  // The CLI passes these in case the runtime is 1.7.x; a 1.8.0 runtime keeps them out of its panes.
  for (const [name, legacy] of Object.entries(LEGACY_SERVE_RUNTIME_ENV_NAMES)) {
    if (env[name] === undefined && env[legacy] !== undefined) {
      env[name] = env[legacy]
    }
    delete env[legacy]
  }
  // A 1.7.x client may have launched this server; keep what it sent, then keep the twins out of its panes.
  for (const [name, legacy] of Object.entries(LEGACY_LOFTD_LAUNCH_ENV_NAMES)) {
    if (env[name] === undefined && env[legacy] !== undefined) {
      env[name] = env[legacy]
    }
    delete env[legacy]
  }
}

export function withAgentLoftEnv<T extends Record<string, string | undefined>>(
  env: T,
  platform: NodeJS.Platform = process.platform
): T {
  const next = { ...env }
  publishAgentLoftEnv(next, platform)
  return next
}
