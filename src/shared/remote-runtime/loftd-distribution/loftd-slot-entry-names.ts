import {
  LEGACY_PROVIDER_EXEC_BINARY,
  LEGACY_SERVER_ENTRY_FILE,
  LEGACY_SERVER_LAUNCHER_FILE,
  LEGACY_TERMINAL_HOST_BINARY,
  LEGACY_WINDOWS_CLI_LAUNCHER_FILE
} from '../../legacy/orca-persisted-names'
import {
  LOFTD_LAUNCHER_FILENAME,
  LOFTD_PROVIDER_EXEC_FILENAME,
  LOFTD_SERVER_ENTRY_FILENAME,
  LOFTD_TERMINAL_HOST_FILENAME,
  LOFTD_WINDOWS_CLI_LAUNCHER_FILENAME
} from './loftd-artifacts'

/** A slot's entry files: 1.8.0's names, or a 1.7.x slot's, which a takeover or rollback still runs. */
export type LoftdSlotEntryNames = { launcher: string; server: string }

export const LOFTD_SLOT_ENTRY_NAMES: LoftdSlotEntryNames = {
  launcher: LOFTD_LAUNCHER_FILENAME,
  server: LOFTD_SERVER_ENTRY_FILENAME
}
export const LEGACY_LOFTD_SLOT_ENTRY_NAMES: LoftdSlotEntryNames = {
  launcher: LEGACY_SERVER_LAUNCHER_FILE,
  server: LEGACY_SERVER_ENTRY_FILE
}
/** Current first: a reader tries each in order. */
export const LOFTD_LAUNCHER_FILENAMES = [
  LOFTD_LAUNCHER_FILENAME,
  LEGACY_SERVER_LAUNCHER_FILE
] as const
export const LOFTD_SERVER_ENTRY_FILENAMES = [
  LOFTD_SERVER_ENTRY_FILENAME,
  LEGACY_SERVER_ENTRY_FILE
] as const

export const isLoftdLauncherFilename = (name: string): boolean =>
  (LOFTD_LAUNCHER_FILENAMES as readonly string[]).includes(name)
export const isLoftdServerEntryFilename = (name: string): boolean =>
  (LOFTD_SERVER_ENTRY_FILENAMES as readonly string[]).includes(name)

/** The launcher beside a server entry of the same generation. */
export function loftdLauncherBesideServerEntry(serverEntry: string): string {
  return serverEntry === LEGACY_SERVER_ENTRY_FILE
    ? LEGACY_SERVER_LAUNCHER_FILE
    : LOFTD_LAUNCHER_FILENAME
}

/** Slot-relative paths of a slot's own binaries, current name first. */
export const LOFTD_SLOT_BINARY_CANDIDATES = {
  terminalHost: [LOFTD_TERMINAL_HOST_FILENAME, `bin/${LEGACY_TERMINAL_HOST_BINARY}`],
  providerExec: [LOFTD_PROVIDER_EXEC_FILENAME, `bin/${LEGACY_PROVIDER_EXEC_BINARY}`],
  windowsCliLauncher: [LOFTD_WINDOWS_CLI_LAUNCHER_FILENAME, LEGACY_WINDOWS_CLI_LAUNCHER_FILE]
} as const
