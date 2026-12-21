const HOST_TOKEN_PREFIX = 'host-token:'
const knownHostTokens = new Set<string>()

/** A host's token may be published in both the 1.7.x and 1.8.0 folders: every one found names this host. */
export function recordManagedHookHostTokens(tokens: readonly (string | undefined)[]): void {
  for (const token of tokens) {
    if (token) {
      knownHostTokens.add(token)
    }
  }
}

/** Lock records name a host by the token their writer read; any token seen on this host matches. */
export function isSameManagedHookHost(recorded: string, current: string): boolean {
  if (recorded === current) {
    return true
  }
  return (
    recorded.startsWith(HOST_TOKEN_PREFIX) &&
    current.startsWith(HOST_TOKEN_PREFIX) &&
    knownHostTokens.has(recorded.slice(HOST_TOKEN_PREFIX.length)) &&
    knownHostTokens.has(current.slice(HOST_TOKEN_PREFIX.length))
  )
}
