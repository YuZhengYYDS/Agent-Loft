import { rewriteLegacyShellCommands } from '../../../../legacy-migration/cli-command-names-step'

// remove in 1.9.0: a 1.7.x client builds `orca claude-teams` itself, and new panes have no `orca`.
export function rewriteClientCommand<T extends string | undefined>(command: T): T {
  return (command === undefined ? command : rewriteLegacyShellCommands(command)) as T
}
