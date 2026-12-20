export function resolveArtifactCloudApiUrl(
  _override?: string,
  _env?: NodeJS.ProcessEnv,
  _packaged?: boolean
): string {
  throw new Error('Cloud sharing is unavailable in Agent Loft.')
}

export function allowsArtifactCloudAuthOverride(
  _env?: NodeJS.ProcessEnv,
  _packaged?: boolean
): boolean {
  return false
}
