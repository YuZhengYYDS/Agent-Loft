// The macOS bundle renames the runtime's native helpers; other platforms keep the upstream names.
export function packagedBinaryName(
  base: string,
  platform: NodeJS.Platform = process.platform
): string {
  return platform === 'darwin' ? `agent-loft-${base}` : `orca-${base}`
}

/** Either name may launch: Linux packages and processes started by Agent Loft <=1.7.0 use loft-. */
export const PROVIDER_OWNER_EXECUTABLES: ReadonlySet<string> = new Set([
  'agent-loft-provider-exec',
  'orca-provider-exec'
])
