import { statSync } from 'node:fs'
import { basename, posix } from 'node:path'
import { describeClaudeProfile, type ClaudeProfileDescriptor } from '../claude-profile-paths'
import { LEGACY_WSL_DATA_DIR } from '../../../../shared/legacy/orca-persisted-names'
import { LOFT_WSL_DATA_DIR } from '../../../../shared/loft-persisted-names'
import { movedWslDataDirPath } from '../../../legacy-migration/wsl-data-dir-names'

export function wslClaudeProfile(
  guestHome: string,
  distro: string,
  accountId: string,
  dataDir: string = LOFT_WSL_DATA_DIR
): { dataRoot: string; profile: ClaudeProfileDescriptor } {
  const dataRoot = posix.join(guestHome, dataDir)
  const profile = describeClaudeProfile(dataRoot, accountId, {
    executionHostId: 'local',
    runtime: 'wsl',
    distro
  })
  return { dataRoot, profile }
}

/** A saved account stays in the 1.7.x folder until 1.8.0/wsl-data-dir moves it and its paths. */
export function savedWslClaudeDataDir(
  account: { wslLinuxAuthPath?: string | null } | null | undefined
): string {
  const saved = account?.wslLinuxAuthPath
  return saved && movedWslDataDirPath(saved) !== null ? LEGACY_WSL_DATA_DIR : LOFT_WSL_DATA_DIR
}

/** In the guest: the 1.7.x folder while it still holds this account, else 1.8.0's. */
export function guestWslClaudeDataDir(guestHome: string, accountId: string): string {
  try {
    if (
      statSync(
        posix.join(guestHome, LEGACY_WSL_DATA_DIR, 'claude-profiles', accountId)
      ).isDirectory()
    ) {
      return LEGACY_WSL_DATA_DIR
    }
  } catch {}
  return LOFT_WSL_DATA_DIR
}

/** Keep pointers separate per build; the shell expands guest-home-relative paths without a WSL query. */
export function wslClaudeProfilePointer(hostDataRoot: string): string {
  const build = basename(hostDataRoot).replace(/[^\w.-]/g, '_')
  return `${LOFT_WSL_DATA_DIR}/claude-profiles/selected-wsl-${build}`
}

/** Legacy layouts contain no managed login and return null. */
export function savedWslClaudeAccountHome(account: {
  id: string
  wslLinuxAuthPath?: string | null
}): string | null {
  const home = account.wslLinuxAuthPath
  return home?.endsWith(`/claude-profiles/${account.id}/home`) ? home : null
}
