// Path rules only: the CLI's startup migrations read them without the move's dependencies.
import { basename, dirname, join } from 'node:path'
import { LEGACY_DOT_DIR, LEGACY_MACHINE_DIR_PREFIX } from '../../shared/legacy/orca-persisted-names'
import {
  LOFT_DOT_DIR,
  LOFT_MACHINE_DIR_PATTERN,
  LOFT_MACHINE_DIR_PREFIX
} from '../../shared/loft-persisted-names'

/** The 1.7.x data root a 1.8.0 one replaces, or null when `dataRoot` is not a host server's default. */
export function legacyServerDataRoot(dataRoot: string): string | null {
  const name = basename(dataRoot)
  if (name === LOFT_DOT_DIR) {
    return join(dirname(dataRoot), LEGACY_DOT_DIR)
  }
  return LOFT_MACHINE_DIR_PATTERN.test(name)
    ? join(
        dirname(dataRoot),
        LEGACY_MACHINE_DIR_PREFIX + name.slice(LOFT_MACHINE_DIR_PREFIX.length)
      )
    : null
}

/** A 1.7.x host server's default root: a 1.8.0 server runs there only to be verified before a move. */
export function isLegacyServerDataRoot(dataRoot: string): boolean {
  const name = basename(dataRoot)
  return (
    name === LEGACY_DOT_DIR ||
    (name.startsWith(LEGACY_MACHINE_DIR_PREFIX) &&
      LOFT_MACHINE_DIR_PATTERN.test(
        LOFT_MACHINE_DIR_PREFIX + name.slice(LEGACY_MACHINE_DIR_PREFIX.length)
      ))
  )
}
