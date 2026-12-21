export const LOFT_CLI_COMMAND_NAME = 'agent-loft'

export function getLoftCliCommandNameForPlatform(_platform: NodeJS.Platform): string {
  return LOFT_CLI_COMMAND_NAME
}

// The 1.8.0 launcher folder; the older cli/bin only holds 1.7.x forwarders for surviving panes.
export const LOFT_CLI_LAUNCHER_DIR_NAME = 'launcher'
