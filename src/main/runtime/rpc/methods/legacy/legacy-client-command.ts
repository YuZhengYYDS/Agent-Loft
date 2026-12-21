import {
  LEGACY_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
} from '../../../../../shared/legacy/orca-persisted-names'
import { LOFT_CLI_COMMAND_NAME } from '../../../../../shared/cli/orca-cli-command-name'

const LEGACY_AGENT_TEAMS = new RegExp(
  `^(?:${LEGACY_IDE_CLI_COMMAND}|${LEGACY_CLI_COMMAND})(?= claude-teams(?:\\s|$))`
)

// remove in 1.9.0: a 1.7.x client builds `orca claude-teams` itself; nothing else is rewritten, so prompts stay intact.
export function rewriteClientCommand<T extends string | undefined>(command: T): T {
  return (
    typeof command === 'string'
      ? command.replace(LEGACY_AGENT_TEAMS, LOFT_CLI_COMMAND_NAME)
      : command
  ) as T
}
