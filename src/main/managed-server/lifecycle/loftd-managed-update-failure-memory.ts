// Remember failures only for this session so restarting retries once.
export type LoftdUpdateFailureHost = { kind: 'ssh' | 'wsl'; id: string }

export type LoftdUpdateFailure = { code: string; reason: string }

const failedThisLaunch = new Map<string, LoftdUpdateFailure>()

function key(host: LoftdUpdateFailureHost): string {
  return `${host.kind}:${host.id}`
}

export function recordLoftdUpdateFailedThisLaunch(
  host: LoftdUpdateFailureHost,
  failure: LoftdUpdateFailure
): void {
  failedThisLaunch.set(key(host), failure)
}

export function loftdUpdateFailureThisLaunch(
  host: LoftdUpdateFailureHost
): LoftdUpdateFailure | null {
  return failedThisLaunch.get(key(host)) ?? null
}

export function loftdUpdateFailedThisLaunch(host: LoftdUpdateFailureHost): boolean {
  return failedThisLaunch.has(key(host))
}

export function clearLoftdUpdateFailedThisLaunch(host: LoftdUpdateFailureHost): void {
  failedThisLaunch.delete(key(host))
}
