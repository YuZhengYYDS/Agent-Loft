import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, link, lstat, readFile, rename, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  LEGACY_BARE_DISPATCHER_MARKER,
  LEGACY_CLI_COMMAND
} from '../../../shared/legacy/orca-persisted-names'
import { quotePosixShellDoubleQuotedApostrophe } from '../../../shared/shell/launch/shell-argument-quoting'

export function buildBareLoftCliScript(launcherPath: string): string {
  return `#!/usr/bin/env bash\nexec ${quotePosixShellDoubleQuotedApostrophe(launcherPath)} "$@"\n`
}

/** Removes only Agent Loft's own dispatcher; a user's own command at that path is left alone. */
export async function removeLinuxBareLoftDispatcher(homePath = homedir()): Promise<boolean> {
  const dispatcherPath = join(homePath, '.local', 'bin', LEGACY_CLI_COMMAND)
  if (!(await isOwnedDispatcher(dispatcherPath))) {
    return false
  }
  const displacedPath = join(
    dirname(dispatcherPath),
    `.${LEGACY_CLI_COMMAND}-removed-dispatcher-${process.pid}-${randomUUID()}`
  )
  try {
    await rename(dispatcherPath, displacedPath)
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return false
    }
    throw error
  }
  if (await isOwnedDispatcher(displacedPath)) {
    await unlink(displacedPath)
    return true
  }
  // A foreign command replaced it between the check and the rename; put that one back.
  await restoreDisplacedDispatcher(displacedPath, dispatcherPath)
  return false
}

async function isOwnedDispatcher(dispatcherPath: string): Promise<boolean> {
  try {
    return (
      (await lstat(dispatcherPath)).isFile() &&
      (await readFile(dispatcherPath, 'utf8')).split('\n')[1] === LEGACY_BARE_DISPATCHER_MARKER
    )
  } catch {
    return false
  }
}

async function publishIfVacant(sourcePath: string, destinationPath: string): Promise<boolean> {
  try {
    await link(sourcePath, destinationPath)
    return true
  } catch (error) {
    if (hasErrorCode(error, 'EEXIST')) {
      return false
    }
  }
  try {
    await copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL)
    return true
  } catch (error) {
    if (hasErrorCode(error, 'EEXIST')) {
      return false
    }
    throw error
  }
}

async function restoreDisplacedDispatcher(
  displacedPath: string,
  dispatcherPath: string
): Promise<void> {
  if (await publishIfVacant(displacedPath, dispatcherPath)) {
    await unlink(displacedPath)
  }
}

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code
}
