import { overlayEnvironmentVariables } from '../../shell/launch/environment-overlay'

export const CLAUDE_ENTRYPOINT_ENV = 'CLAUDE_CODE_ENTRYPOINT'
const LOFT_CLAUDE_CHAT_ENTRYPOINT = 'orca'

/** Only structured chats own this identity; other Claude processes retain their CLI default. */
export function withLoftClaudeChatEntrypoint(
  env: Readonly<Record<string, string>>,
  platform: NodeJS.Platform
): Record<string, string> {
  return overlayEnvironmentVariables(
    env,
    { [CLAUDE_ENTRYPOINT_ENV]: LOFT_CLAUDE_CHAT_ENTRYPOINT },
    platform
  )
}
