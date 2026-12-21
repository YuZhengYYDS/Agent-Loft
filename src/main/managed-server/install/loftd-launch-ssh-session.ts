/** macOS pins Local Network attribution at spawn: SSH-launched terminals can lose LAN access after sshd-session exits (#25934; Apple TN3179). Record the nearest session plus start time and matching slot PID; preserve earlier attribution while a live terminal daemon survives loftd restarts. */
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { ORCAD_PID_FILENAME } from './loftd-remote-host-support'

export const LOFTD_LAUNCH_SSH_SESSION_FILENAME = '.orcad-launch-ssh-session'

const LOCAL_NETWORK_PRIVACY_MAJOR = 15
// Bounds the ancestor walk; real chains are a few processes deep.
const MAX_ANCESTOR_DEPTH = 32

export function recordsLoftdLaunchSshSession(host: RemoteHostPlatform): boolean {
  return host.os === 'darwin'
}

/** Choose the nearest sshd ancestor, which exits with this session; a listener farther up would remain alive. */
export function loftdSshSessionAncestorShellFunction(): string {
  return (
    'loftd_ssh_session() { loftd_sp=$1; loftd_si=0; ' +
    `while [ "$loftd_si" -lt ${MAX_ANCESTOR_DEPTH} ]; do ` +
    'case "$loftd_sp" in "" | *[!0-9]* | 0 | 1) return 1;; esac; ' +
    'loftd_sc=$(ps -o comm= -p "$loftd_sp" 2>/dev/null) || return 1; ' +
    'case "${loftd_sc##*/}" in sshd*) ' +
    'loftd_ss=$(ps -o lstart= -p "$loftd_sp" 2>/dev/null) || return 1; ' +
    // Why unquoted: normalizes lstart's padding so a later read compares equal.
    'echo "$loftd_sp" $loftd_ss; return 0;; esac; ' +
    'loftd_sp=$(ps -o ppid= -p "$loftd_sp" 2>/dev/null | tr -d " "); ' +
    'loftd_si=$((loftd_si + 1)); done; return 1; };'
  )
}

/** Capture before detach without failing launch. */
export function captureLoftdLaunchSshSessionCommand(): string {
  return (
    `${loftdSshSessionAncestorShellFunction()} ` +
    'loftd_session=$(loftd_ssh_session "$$" 2>/dev/null) || loftd_session=;'
  )
}

function recordPath(host: RemoteHostPlatform, userDataDir: string): string {
  return quotePosixShell(joinRemotePath(host, userDataDir, LOFTD_LAUNCH_SSH_SESSION_FILENAME))
}

/** Return 0 for this root's live daemon, 1 for absence, 2 for unreadable argv; PID files alone may name recycled processes. */
function liveDaemonShellFunction(host: RemoteHostPlatform, userDataDir: string): string {
  const daemonDir = quotePosixShell(joinRemotePath(host, userDataDir, 'daemon'))
  return (
    `loftd_daemon_live() { loftd_ddir=${daemonDir}; for loftd_df in "$loftd_ddir"/daemon-v*.pid; do ` +
    '[ -f "$loftd_df" ] || continue; ' +
    'loftd_dp=$(sed -n \'s/.*"pid":\\([0-9][0-9]*\\).*/\\1/p\' "$loftd_df" | head -n 1); ' +
    '[ -n "$loftd_dp" ] || continue; ' +
    'kill -0 "$loftd_dp" 2>/dev/null || continue; ' +
    'loftd_da=$(ps -o args= -p "$loftd_dp" 2>/dev/null); [ -n "$loftd_da" ] || return 2; ' +
    'case "$loftd_da" in *daemon-entry*"$loftd_ddir"* | *"$loftd_ddir"*daemon-entry*) return 0;; esac; ' +
    'done; return 1; };'
  )
}

/** After recording $!, preserve the live daemon's earlier session; otherwise record this launch's session. */
export function writeLoftdLaunchSshSessionCommand(
  host: RemoteHostPlatform,
  userDataDir: string
): string {
  const file = recordPath(host, userDataDir)
  return (
    // First-deploy detach may run before loftd creates its data root.
    `{ loftd_bg=$!; ( umask 077; mkdir -p ${quotePosixShell(userDataDir)} ); ` +
    `${liveDaemonShellFunction(host, userDataDir)} ` +
    'loftd_daemon_live; loftd_dl=$?; ' +
    'if [ "$loftd_dl" = 0 ]; then ' +
    `loftd_prev=$(cat ${file}); rm -f ${file}; set -- $loftd_prev; ` +
    `[ "$#" -lt 3 ] || { shift; ( umask 077; echo "$loftd_bg" "$@" > ${file} ); }; ` +
    // Unreadable daemon identity leaves attribution unknown, never assigned to this launch.
    `elif [ "$loftd_dl" = 2 ]; then rm -f ${file}; ` +
    `else rm -f ${file}; [ -z "$loftd_session" ] || ` +
    `( umask 077; echo "$loftd_bg" $loftd_session > ${file} ); fi; :; } 2>/dev/null`
  )
}

export function loftdLaunchSshSessionProbeCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  userDataDir: string
): string {
  const file = recordPath(host, userDataDir)
  const pidFile = quotePosixShell(joinRemotePath(host, remoteInstallDir, ORCAD_PID_FILENAME))
  return [
    'loftd_mac=$(sw_vers -productVersion 2>/dev/null) || { echo NOT_APPLICABLE; exit 0; };',
    'loftd_major=${loftd_mac%%.*};',
    'case "$loftd_major" in "" | *[!0-9]*) echo UNVERIFIABLE; exit 0;; esac;',
    `[ "$loftd_major" -ge ${LOCAL_NETWORK_PRIVACY_MAJOR} ] || { echo NOT_APPLICABLE; exit 0; };`,
    `loftd_rec=$(cat ${file} 2>/dev/null) || { echo NOT_RECORDED; exit 0; };`,
    `loftd_pid=$(cat ${pidFile} 2>/dev/null);`,
    'set -- $loftd_rec;',
    'case "$1:$2" in *[!0-9:]* | :* | *:) echo NOT_RECORDED; exit 0;; esac;',
    '[ "$1" = "$loftd_pid" ] || { echo NOT_RECORDED; exit 0; };',
    'loftd_sshd=$2; shift 2; loftd_want=$*;',
    // A ps that can't list this shell can't prove another process absent.
    'ps -o pid= -p "$$" >/dev/null 2>&1 || { echo UNVERIFIABLE; exit 0; };',
    'loftd_now=$(ps -o lstart= -p "$loftd_sshd" 2>/dev/null); loftd_now=$(echo $loftd_now);',
    // A reused PID with another start time is a different process: the session is gone.
    'if [ -z "$loftd_now" ] || [ "$loftd_now" != "$loftd_want" ]; then echo EXITED; else echo LIVE; fi'
  ].join(' ')
}

/** `not-recorded` covers older launches and clients: the condition is unknown, never assumed. */
export type LoftdLaunchSshSession =
  | 'live'
  | 'exited'
  | 'unverifiable'
  | 'not-recorded'
  | 'not-applicable'

export function parseLoftdLaunchSshSession(output: string): LoftdLaunchSshSession {
  switch (output.trim().split('\n').pop()?.trim() ?? '') {
    case 'LIVE':
      return 'live'
    case 'EXITED':
      return 'exited'
    case 'NOT_RECORDED':
      return 'not-recorded'
    case 'NOT_APPLICABLE':
      return 'not-applicable'
    default:
      return 'unverifiable'
  }
}
