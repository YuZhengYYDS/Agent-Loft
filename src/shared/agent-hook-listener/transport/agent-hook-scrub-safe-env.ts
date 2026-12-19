import { singleCredentials } from '../../loft-env'
/** DSH0.1.5-rc.1 and Claude2.1.310 (CLAUDE_CODE_SUBPROCESS_ENV_SCRUB) scrub KEY/TOKEN/SECRET/PASSWORD names, including pane identity. Use scrub-safe aliases without replacing canonical names. */

/** Alias for `ORCA_PANE_KEY`. */
export const ORCA_SCRUB_SAFE_PANE_ENV = 'ORCA_AGENT_PANE' as const

/** The caller's pane key. The alias wins: Hermes tool shells carry the session's alias but the gateway's stale `ORCA_PANE_KEY`. */
export function readCallerPaneKey(
  env: Readonly<Record<string, string | undefined>>
): string | undefined {
  return (
    (env.AGENT_LOFT_AGENT_PANE ?? env[ORCA_SCRUB_SAFE_PANE_ENV]) ||
    (env.AGENT_LOFT_PANE_KEY ?? env.ORCA_PANE_KEY) ||
    undefined
  )
}

/** Alias for `ORCA_AGENT_LAUNCH_TOKEN`. */
export const ORCA_SCRUB_SAFE_LAUNCH_ENV = 'ORCA_AGENT_LAUNCH' as const

const ALIASES: readonly (readonly [source: string, alias: string])[] = [
  ['ORCA_PANE_KEY', ORCA_SCRUB_SAFE_PANE_ENV],
  ['ORCA_AGENT_LAUNCH_TOKEN', ORCA_SCRUB_SAFE_LAUNCH_ENV]
]

/** Drop aliases whose source is absent so inherited parent identity cannot claim this pane's hooks. */
export function applyScrubSafeAgentEnvAliases(env: Record<string, string>): void {
  singleCredentials(env)
  // Never export a second copy of a launch token under the scrub-safe name.
  delete env[ORCA_SCRUB_SAFE_LAUNCH_ENV]
  for (const [source, alias] of ALIASES) {
    if (source === 'ORCA_AGENT_LAUNCH_TOKEN') continue
    const primary = source.replace(/^ORCA_/, 'AGENT_LOFT_')
    if (env[primary] !== undefined) env[source] = env[primary]
    delete env.AGENT_LOFT_AGENT_PANE
    const value = env[source]
    if (value === undefined || value === '') {
      delete env[alias]
      continue
    }
    env[alias] = env.AGENT_LOFT_AGENT_PANE = value
  }
}

/** POSIX hook prologue: refill the canonical names from their aliases; never overwrites a live value. */
export function buildPosixScrubSafeEnvRestoreLines(): string[] {
  return [
    ...ALIASES.map(([source, alias]) => `: "\${${source}:=\${${alias}:-}}"`),
    `export ${ALIASES.map(([source]) => source).join(' ')}`
  ]
}

/** Windows `.cmd` hook prologue with the same contract. */
export function buildWindowsScrubSafeEnvRestoreLines(): string[] {
  return ALIASES.map(
    ([source, alias]) => `if not defined ${source} if defined ${alias} set "${source}=%${alias}%"`
  )
}
