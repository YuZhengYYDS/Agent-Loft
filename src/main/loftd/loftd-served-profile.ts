// The Agent Loft profile this loftd opened at startup, which it serves for the process's life.

let served: string | null = null

export function recordLoftdServedProfile(profileId: string): void {
  served = profileId
}

/** Null before a profile opens: nothing is served yet. */
export function loftdServedProfileId(): string | null {
  return served
}
