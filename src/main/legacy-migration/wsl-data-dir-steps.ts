import { LEGACY_WSL_DATA_DIR } from '../../shared/legacy/orca-persisted-names'
import { LOFT_MOVED_FROM_LEGACY_DIR, LOFT_WSL_DATA_DIR } from '../../shared/loft-persisted-names'
import { quotePosixShell } from '../../shared/shell/launch/shell-argument-quoting'
import { hostFolderMovedNotice } from './host-folder-moved-notice'
import { movedWslDataDirPath } from './wsl-data-dir-names'

export const WSL_DATA_DIR_STEP_ID = '1.8.0/wsl-data-dir'

const RESULT_PREFIX = 'loft-wsl-data-dir:'

export type WslDataDirMoveOutcome =
  | { state: 'moved' }
  | { state: 'absent' }
  | { state: 'deferred'; pids: number[] }

/**
 * Moves `~/.local/share/orca` to `~/.local/share/agent-loft` in one guest and leaves a notice file.
 * Waits while any process names the old folder in its environment (CODEX_HOME, CLAUDE_CONFIG_DIR,
 * the Claude profile pointer) or has its cwd or an open file in it. Reruns finish a crashed move.
 */
export function wslDataDirMoveScript(): string {
  const oldPattern = LEGACY_WSL_DATA_DIR.replace(/[.]/g, '\\.')
  return [
    'set -u',
    `old="\${HOME%/}/${LEGACY_WSL_DATA_DIR}"`,
    `new="\${HOME%/}/${LOFT_WSL_DATA_DIR}"`,
    `say() { printf '${RESULT_PREFIX}%s\\n' "$1"; }`,
    'notice() {',
    '  [ -e "$old" ] || [ -L "$old" ] && return 0',
    `  printf '%s' ${quotePosixShell(hostFolderMovedNotice(`~/${LOFT_WSL_DATA_DIR}`))} > "$old.notice.$$"`,
    '  mv -f "$old.notice.$$" "$old"',
    '}',
    'if [ -L "$old" ] || [ ! -d "$old" ]; then',
    '  if [ -d "$new" ]; then notice; say moved; else say absent; fi',
    '  exit 0',
    'fi',
    'users=""',
    'if [ -d /proc/self/fd ]; then',
    '  for p in /proc/[0-9]*; do',
    '    pid=${p#/proc/}',
    '    [ "$pid" = "$$" ] && continue',
    `    if tr '\\000' '\\n' < "$p/environ" 2>/dev/null | grep -Eq '${oldPattern}(/|:|$)'; then users="$users $pid"; continue; fi`,
    '    cwd=$(readlink "$p/cwd" 2>/dev/null || true)',
    '    case "$cwd" in "$old"|"$old"/*) users="$users $pid"; continue ;; esac',
    '    for fd in "$p"/fd/*; do',
    '      target=$(readlink "$fd" 2>/dev/null || true)',
    '      case "$target" in "$old"|"$old"/*) users="$users $pid"; continue 2 ;; esac',
    '    done',
    '  done',
    'else',
    // No /proc (a macOS sandbox host, which hides environments): open files and cwds only.
    '  users=$(lsof -t +D "$old" 2>/dev/null | sort -u | while read -r pid; do [ "$pid" = "$$" ] || printf \' %s\' "$pid"; done)',
    'fi',
    'if [ -n "$users" ]; then say "deferred$users"; exit 0; fi',
    'merge() {',
    '  for entry in "$1"/* "$1"/.[!.]* "$1"/..?*; do',
    '    [ -e "$entry" ] || [ -L "$entry" ] || continue',
    '    name=${entry##*/}',
    '    if [ ! -e "$2/$name" ] && [ ! -L "$2/$name" ]; then mv "$entry" "$2/$name"',
    '    elif [ -d "$entry" ] && [ ! -L "$entry" ] && [ -d "$2/$name" ] && [ ! -L "$2/$name" ]; then merge "$entry" "$2/$name"',
    '    fi',
    '  done',
    '  rmdir "$1" 2>/dev/null || true',
    '}',
    'mkdir -p "${new%/*}"',
    'if [ ! -e "$new" ] && [ ! -L "$new" ]; then mv "$old" "$new"; fi',
    'if [ -d "$old" ] && [ ! -L "$old" ]; then',
    '  merge "$old" "$new"',
    // What both held stays readable beside the new folder; the old name becomes the notice.
    '  if [ -d "$old" ]; then',
    `    kept="$new/${LOFT_MOVED_FROM_LEGACY_DIR}/$(date -u +%Y%m%dT%H%M%SZ)-$$"`,
    '    mkdir -p "$kept" && mv "$old" "$kept/"',
    '  fi',
    'fi',
    'notice',
    'say moved'
  ].join('\n')
}

export function parseWslDataDirMoveOutput(stdout: string): WslDataDirMoveOutcome | null {
  const line = stdout.split(/\r?\n/u).findLast((entry) => entry.startsWith(RESULT_PREFIX))
  const result = line?.slice(RESULT_PREFIX.length).trim()
  if (result === 'moved' || result === 'absent') {
    return { state: result }
  }
  if (result?.startsWith('deferred')) {
    const pids = result
      .slice('deferred'.length)
      .trim()
      .split(/\s+/u)
      .map(Number)
      .filter((pid) => Number.isInteger(pid) && pid > 0)
    return { state: 'deferred', pids }
  }
  return null
}

type WslAccountPaths = {
  wslDistro?: string | null
  managedHomePath?: string
  wslLinuxHomePath?: string | null
  managedAuthPath?: string
  wslLinuxAuthPath?: string | null
}

const PATH_FIELDS = [
  'managedHomePath',
  'wslLinuxHomePath',
  'managedAuthPath',
  'wslLinuxAuthPath'
] as const

/** The account with its paths in `distro` moved to the 1.8.0 folder; the same object when none were. */
export function withMovedWslDataDirPaths<T extends WslAccountPaths>(account: T, distro: string): T {
  if (account.wslDistro !== distro) {
    return account
  }
  let next = account
  for (const field of PATH_FIELDS) {
    const value = account[field]
    const moved = typeof value === 'string' ? movedWslDataDirPath(value) : null
    if (moved !== null) {
      next = { ...next, [field]: moved }
    }
  }
  return next
}

/** Distros whose saved accounts still point into the 1.7.x folder. */
export function distrosWithLegacyWslDataDirPaths(accounts: readonly WslAccountPaths[]): string[] {
  const distros = new Set<string>()
  for (const account of accounts) {
    if (account.wslDistro && withMovedWslDataDirPaths(account, account.wslDistro) !== account) {
      distros.add(account.wslDistro)
    }
  }
  return [...distros]
}
