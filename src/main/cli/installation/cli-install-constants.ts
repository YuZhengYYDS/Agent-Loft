import {
  LEGACY_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
} from '../../../shared/legacy/orca-persisted-names'

export const DEFAULT_MAC_COMMAND_PATH = '/usr/local/bin/agent-loft'
export const DEV_COMMAND_NAME = 'orca-dev'
/** Commands 1.7.x registered in ~/.local/bin on Linux; one is removed only when it points at this app. */
export const LEGACY_LINUX_COMMAND_NAMES = [LEGACY_IDE_CLI_COMMAND, LEGACY_CLI_COMMAND] as const
export const DEV_LAUNCHER_DIR = ['cli', 'bin'] as const
// Cold PowerShell start plus the WM_SETTINGCHANGE broadcast exceeded 5 s on low-spec machines.
export const WINDOWS_PATH_WRITE_TIMEOUT_MS = 15_000
