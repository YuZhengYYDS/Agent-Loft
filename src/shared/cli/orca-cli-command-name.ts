export const LOFT_CLI_COMMAND_NAME = 'agent-loft'

export function getLoftCliCommandNameForPlatform(_platform: NodeJS.Platform): string {
  return LOFT_CLI_COMMAND_NAME
}
