import { posix } from 'node:path'
import { parseWslUncPath } from '../../shared/file-access/wsl-paths'
import { LEGACY_WSL_DATA_DIR } from '../../shared/legacy/orca-persisted-names'
import { LOFT_MOVED_FROM_LEGACY_DIR, LOFT_WSL_DATA_DIR } from '../../shared/loft-persisted-names'
import { quotePosixShell } from '../../shared/shell/launch/shell-argument-quoting'
import { hostFolderMovedNotice } from './host-folder-moved-notice'
import { movedWslDataDirPath } from './wsl-data-dir-names'

export const WSL_DATA_DIR_STEP_ID = '1.8.0/wsl-data-dir'

const RESULT_PREFIX = 'loft-wsl-data-dir:'

export type WslDataDirMoveOutcome =
  /** `home` is the guest `$HOME` whose folder moved; only saved paths under it follow. */
  | { state: 'moved'; home: string }
  | { state: 'absent' }
  | { state: 'deferred'; pids: number[] }
  /** The old name is a symlink or a mount point: what it reaches is the user's, so nothing moves. */
  | { state: 'refused' }
  /** Another pass holds the guest lock. */
  | { state: 'busy' }
  /** The folder could not move (permissions, a mount point); saved paths stay. */
  | { state: 'failed' }

/**
 * Moves `~/.local/share/orca` to `~/.local/share/agent-loft` in one guest and leaves a notice file.
 * Waits while any process names the old folder in its environment (CODEX_HOME, CLAUDE_CONFIG_DIR,
 * the Claude profile pointer) or has its cwd or an open file in it; a process that starts during
 * the rename puts the folder back. Reports `moved` only once the new folder exists and the old
 * name is the notice. Reruns finish a crashed move.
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
    `  printf '%s' ${quotePosixShell(hostFolderMovedNotice(`~/${LOFT_WSL_DATA_DIR}`))} > "$old.notice.$$" &&`,
    '    mv -f "$old.notice.$$" "$old"',
    '}',
    // The Claude profile pointers name a profile home; they follow the folder.
    'repoint() {',
    '  for f in "$new"/claude-profiles/selected-wsl-*; do',
    '    [ -f "$f" ] && [ ! -L "$f" ] || continue',
    '    h=$(cat "$f")',
    '    case "$h" in "$old"|"$old"/*) printf \'%s\' "$new${h#"$old"}" > "$f.$$" && mv -f "$f.$$" "$f" ;; esac',
    '  done',
    '}',
    'finish() {',
    '  if [ -d "$new" ] && [ ! -L "$new" ] && [ -f "$old" ] && [ ! -L "$old" ]; then',
    '    repoint; say "moved ${HOME%/}"',
    '  else say failed; fi',
    '}',
    // One scan: no fork per process or open file. A scan it cannot run counts as in use.
    'scan_ok() {',
    '  if [ -d /proc/self/fd ]; then',
    "    printf 'ax\\0' | grep -qEz 'x$' 2>/dev/null &&",
    '      [ -n "$(find /proc/self/cwd -maxdepth 0 -lname \'/*\' 2>/dev/null)" ]',
    '  else command -v lsof >/dev/null 2>&1; fi',
    '}',
    'users_of() {',
    '  scan_ok || return 2',
    '  if [ -d /proc/self/fd ]; then',
    `    { grep -lsEz -- '${oldPattern}(/|:|$)' /proc/[0-9]*/environ`,
    '      find /proc/[0-9]*/cwd /proc/[0-9]*/fd/ -maxdepth 1 \\( -lname "$1" -o -lname "$1/*" \\) 2>/dev/null',
    "    } | sed -n 's#^/proc/\\([0-9]*\\)/.*#\\1#p' | sort -un | while read -r pid; do",
    '      [ "$pid" = "$$" ] || printf \' %s\' "$pid"; done',
    '  else',
    // No /proc (a macOS sandbox host, which hides environments): open files and cwds only.
    '    lsof -t +D "$1" 2>/dev/null | sort -u | while read -r pid; do [ "$pid" = "$$" ] || printf \' %s\' "$pid"; done',
    '  fi',
    '}',
    'dev() { stat -c %d "$1" 2>/dev/null || stat -f %d "$1" 2>/dev/null; }',
    // Renames onto a free name only, never into or over a folder made there meanwhile. GNU -T
    // narrows the race (it would replace an empty folder, so the name is checked first too).
    'mv_t=; mv --version >/dev/null 2>&1 && mv_t=-T',
    'move_to() {',
    '  [ -e "$1" ] && [ ! -e "$2" ] && [ ! -L "$2" ] && mv $mv_t "$1" "$2"',
    '}',
    // Puts a folder back at the old name, unless something made a new one there meanwhile.
    'put_back() {',
    '  if move_to "$1" "$old"; then say "$2"; else say failed; fi',
    '  exit 0',
    '}',
    'merge() {',
    '  for entry in "$1"/* "$1"/.[!.]* "$1"/..?*; do',
    '    [ -e "$entry" ] || [ -L "$entry" ] || continue',
    '    name=${entry##*/}',
    '    if [ ! -e "$2/$name" ] && [ ! -L "$2/$name" ]; then mv -n "$entry" "$2/$name"',
    '    elif [ -d "$entry" ] && [ ! -L "$entry" ] && [ -d "$2/$name" ] && [ ! -L "$2/$name" ]; then merge "$entry" "$2/$name"',
    '    fi',
    '  done',
    '  rmdir "$1" 2>/dev/null || true',
    '}',
    // What both held stays readable beside the new folder.
    'kept_n=0',
    'keep_rest() {',
    '  kept_n=$((kept_n + 1))',
    `  kept="$new/${LOFT_MOVED_FROM_LEGACY_DIR}/$(date -u +%Y%m%dT%H%M%SZ)-$$-$kept_n"`,
    '  mkdir -p "$kept" && move_to "$1" "$kept/${old##*/}"',
    '}',
    'if [ -L "$old" ]; then say refused; exit 0; fi',
    'mkdir -p "${new%/*}" || { say failed; exit 0; }',
    'if command -v flock >/dev/null 2>&1; then',
    '  exec 9>"${new%/*}/.agent-loft-data-dir-move.lock" && flock -n 9 || { say busy; exit 0; }',
    'fi',
    // A merge that crashed part way left the rest staged; it goes back and the pass starts over.
    // If a process made the old folder again meanwhile, the stage merges into that one.
    `stage="\${new%/*}/.agent-loft-data-dir-merge"`,
    'if [ -d "$stage" ] && [ ! -L "$stage" ]; then',
    '  if [ -d "$old" ] && [ ! -L "$old" ]; then',
    '    merge "$stage" "$old"',
    '    if [ -d "$stage" ]; then keep_rest "$stage" || { say failed; exit 0; }; fi',
    '  elif ! move_to "$stage" "$old"; then say failed; exit 0; fi',
    'fi',
    'if [ ! -d "$old" ]; then',
    '  if [ -d "$new" ]; then notice; finish; else say absent; fi',
    '  exit 0',
    'fi',
    // A mount point cannot be renamed or archived; what is mounted there is the user's.
    'if command -v mountpoint >/dev/null 2>&1 && mountpoint -q "$old"; then say refused; exit 0; fi',
    'if [ "$(dev "$old")" != "$(dev "${old%/*}")" ]; then say refused; exit 0; fi',
    'users=$(users_of "$old") || { say deferred; exit 0; }',
    'if [ -n "$users" ]; then say "deferred$users"; exit 0; fi',
    // Each path renames first and checks again, so a process that started meanwhile puts it back.
    'if [ ! -e "$new" ] && [ ! -L "$new" ]; then',
    '  move_to "$old" "$new" 2>/dev/null || { say failed; exit 0; }',
    '  late=$(users_of "$new") || late=\' ?\'',
    '  [ -z "$late" ] || put_back "$new" "deferred$late"',
    'elif [ -d "$new" ] && [ ! -L "$new" ]; then',
    '  move_to "$old" "$stage" 2>/dev/null || { say failed; exit 0; }',
    '  late=$(users_of "$stage") || late=\' ?\'',
    '  [ -z "$late" ] || put_back "$stage" "deferred$late"',
    '  merge "$stage" "$new"',
    // The old name becomes the notice.
    '  if [ -d "$stage" ]; then keep_rest "$stage" || put_back "$stage" failed; fi',
    'fi',
    'notice',
    'finish'
  ].join('\n')
}

export function parseWslDataDirMoveOutput(stdout: string): WslDataDirMoveOutcome | null {
  const line = stdout.split(/\r?\n/u).findLast((entry) => entry.startsWith(RESULT_PREFIX))
  const result = line?.slice(RESULT_PREFIX.length)
  if (result?.startsWith('moved /')) {
    return { state: 'moved', home: result.slice('moved '.length) }
  }
  const word = result?.trim()
  if (word === 'absent' || word === 'refused' || word === 'busy' || word === 'failed') {
    return { state: word }
  }
  if (word?.startsWith('deferred')) {
    const pids = word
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

/** The Linux form of a saved guest path (Linux or `\\wsl$` UNC), or null. */
function guestLinuxPath(path: string): string | null {
  return path.startsWith('/') ? path : (parseWslUncPath(path)?.linuxPath ?? null)
}

/**
 * The account with its paths in `distro` moved to the 1.8.0 folder; the same object when none were.
 * With `home`, only paths under that guest home's 1.7.x folder move.
 */
export function withMovedWslDataDirPaths<T extends WslAccountPaths>(
  account: T,
  distro: string,
  home?: string
): T {
  if (account.wslDistro?.trim().toLowerCase() !== distro.trim().toLowerCase()) {
    return account
  }
  const legacyRoot = home === undefined ? null : posix.join(home, LEGACY_WSL_DATA_DIR)
  let next = account
  for (const field of PATH_FIELDS) {
    const value = account[field]
    if (typeof value !== 'string') {
      continue
    }
    const linux = legacyRoot === null ? null : guestLinuxPath(value)
    if (legacyRoot !== null && !(linux === legacyRoot || linux?.startsWith(`${legacyRoot}/`))) {
      continue
    }
    const moved = movedWslDataDirPath(value)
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
