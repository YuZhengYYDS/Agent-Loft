import {
  LEGACY_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
} from '../../../shared/legacy/orca-persisted-names'

/** Commands 1.7.x registered in a WSL distro; each is removed when it carries the managed marker. */
export function legacyWslCommandPaths(commandDirectory: string): string[] {
  return [LEGACY_IDE_CLI_COMMAND, LEGACY_CLI_COMMAND].map((name) => `${commandDirectory}/${name}`)
}
