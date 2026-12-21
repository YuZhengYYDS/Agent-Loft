import type { IncomingHttpHeaders } from 'node:http'
import { LEGACY_AGENT_HOOK_HEADER_PREFIX } from '../legacy/orca-persisted-names'

// Hook scripts and agent plugins are files in the user's agent config (and in WSL and remote hosts)
// that an older build may have installed, and the WSL relay ships older bytes. So the listener
// accepts both header spellings, and the scripts this build writes keep sending the legacy one
// until 1.9.0, when no installed script can predate this rename.
export const AGENT_HOOK_HEADER_PREFIX = 'x-loft-'

/** Both spellings of one hook header, new first; `suffix` is e.g. `agent-hook-token`. */
export function hookHeaderNames(suffix: string): readonly [string, string] {
  return [`${AGENT_HOOK_HEADER_PREFIX}${suffix}`, `${LEGACY_AGENT_HOOK_HEADER_PREFIX}${suffix}`]
}

export function readHookHeaderValue(
  headers: IncomingHttpHeaders,
  suffix: string
): string | undefined {
  for (const name of hookHeaderNames(suffix)) {
    const value = headers[name]
    const first = Array.isArray(value) ? value[0] : value
    if (first !== undefined) {
      return first
    }
  }
  return undefined
}

export function readHookTokenHeader(headers: IncomingHttpHeaders): string | undefined {
  return readHookHeaderValue(headers, 'agent-hook-token')
}

/** A response header set under both spellings, for a plugin that may be either build's. */
export function hookHeaderPair(suffix: string, value: string): Record<string, string> {
  return Object.fromEntries(hookHeaderNames(suffix).map((name) => [name, value]))
}
