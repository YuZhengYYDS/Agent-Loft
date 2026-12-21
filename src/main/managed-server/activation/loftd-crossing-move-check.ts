// After a move off 1.7.x commits, the new server's startup renames the old folders into the new
// ones. Check before anything stops that those renames can succeed, so a commit never strands the host.
import { posix } from 'node:path'
import { LEGACY_DOT_DIR, LEGACY_REMOTE_DIR } from '../../../shared/legacy/orca-persisted-names'
import { LOFT_DOT_DIR, LOFT_HOST_INSTALL_NAMES } from '../../../shared/loft-persisted-names'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  execLoftdRemote,
  type LoftdRemoteExecTarget
} from '../install/loftd-remote-runtime-control'

export const LOFTD_HOST_CROSSING_MOVE_REFUSED_CODE = 'loftd_host_crossing_move_refused'

const OK = 'LOFT_MOVE_OK'
const REFUSED = 'LOFT_MOVE_REFUSED'

/** Each old folder and the folder its entries are renamed into. */
export function crossingMovePairs(input: {
  legacyUserDataDir: string
  loftUserDataDir: string
  legacyRemoteHome: string
  loftRemoteHome: string
}): [from: string, into: string][] {
  const pairs: [string, string][] = [[input.legacyUserDataDir, input.loftUserDataDir]]
  if (posix.basename(input.legacyUserDataDir) !== LEGACY_DOT_DIR) {
    // A machine root also takes the login home's shared profile state along.
    const home = posix.dirname(input.legacyUserDataDir)
    pairs.push([posix.join(home, LEGACY_DOT_DIR), posix.join(home, LOFT_DOT_DIR)])
  }
  pairs.push([
    posix.join(input.legacyRemoteHome, LEGACY_REMOTE_DIR),
    posix.join(input.loftRemoteHome, LOFT_HOST_INSTALL_NAMES.remoteDir)
  ])
  return pairs
}

/** Prints LOFT_MOVE_OK, or LOFT_MOVE_REFUSED and the first reason. Read-only. */
export function crossingMoveCheckCommand(pairs: readonly [string, string][]): string {
  return [
    // GNU and BusyBox stat take -c; BSD stat takes -f.
    'dev() { stat -c %d "$1" 2>/dev/null || stat -f %d "$1" 2>/dev/null; };',
    `refuse() { echo "${REFUSED} $1"; exit 0; };`,
    // A machine-key server on another computer registers in a shared home's profile state.
    'others() { for o in "$1"/.profile-state-access/maintenance/*.owner "$1"/.profile-state-access/participants/*/*.owner; do',
    '[ -f "$o" ] || continue; h=$(sed -n \'s/.*"host":"\\([^"]*\\)".*/\\1/p\' "$o");',
    '[ -n "$h" ] && [ "$h" != "$(hostname)" ] && refuse "a server on $h still uses $1"; done; };',
    'check() { f=$1; t=$2;',
    '[ -L "$f" ] && refuse "$f is a symbolic link";',
    '[ -d "$f" ] || return 0; others "$f";',
    'd=$(dev "$f"); [ -n "$d" ] || refuse "$f could not be read";',
    '[ "$d" = "$(dev "$(dirname "$f")")" ] || refuse "$f is a mount point";',
    'for e in "$f"/* "$f"/.[!.]* "$f"/..?*; do [ -d "$e" ] && [ ! -L "$e" ] || continue;',
    '[ "$(dev "$e")" = "$d" ] || refuse "$e is a mount point"; done;',
    'a=$t; while [ ! -e "$a" ]; do a=$(dirname "$a"); done;',
    '[ "$(dev "$a")" = "$d" ] || refuse "$f and $t are on different file systems";',
    '[ -w "$f" ] && [ -w "$(dirname "$f")" ] && [ -w "$a" ] || refuse "$f or $a is not writable";',
    '};',
    ...pairs.map(([from, into]) => `check ${quotePosixShell(from)} ${quotePosixShell(into)};`),
    `echo ${OK}`
  ].join(' ')
}

/** Null when every rename can succeed; otherwise why the move cannot start. */
export async function crossingMoveRefusal(
  remote: LoftdRemoteExecTarget,
  pairs: readonly [string, string][]
): Promise<string | null> {
  const output = await execLoftdRemote(remote, crossingMoveCheckCommand(pairs))
  const line = output
    .split('\n')
    .map((value) => value.trim())
    .findLast((value) => value === OK || value.startsWith(`${REFUSED} `))
  if (line === OK) {
    return null
  }
  const reason = line ? line.slice(REFUSED.length + 1) : 'the check gave no answer'
  return (
    `Agent Loft 1.8 cannot move this host's Agent Loft 1.7 data: ${reason}. Nothing was ` +
    'stopped or changed. Reconnect once that is resolved, for example after the 1.7 server on ' +
    'the other computer stops, or after the folder is moved onto the home folder\u2019s own disk.'
  )
}

/** For a move off 1.7.x: null when nothing is in the way, or the refusal to report. */
export async function unmovableCrossingRefusal(
  options: LoftdRemoteExecTarget & { userDataDir: string; remoteHome: string },
  crossing: { legacyRemoteHome: string; loftUserDataDir?: string }
): Promise<{ code: string; reason: string } | null> {
  if (!crossing.loftUserDataDir) {
    return null
  }
  const reason = await crossingMoveRefusal(
    options,
    crossingMovePairs({
      legacyUserDataDir: options.userDataDir,
      loftUserDataDir: crossing.loftUserDataDir,
      legacyRemoteHome: crossing.legacyRemoteHome,
      loftRemoteHome: options.remoteHome
    })
  )
  return reason ? { code: LOFTD_HOST_CROSSING_MOVE_REFUSED_CODE, reason } : null
}
