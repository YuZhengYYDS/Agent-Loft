/** The Linux account a WSL host runs as, its orcad key, and any other account's orcad in the distro (#49180). */
import { LoftdHostUnsupportedError } from '../../loftd/diagnostics/loftd-host-unavailable'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import { createWslLoftdHostTransport } from './wsl-loftd-host-transport'
import { pinnedWslHostLinuxUser } from './wsl-loftd-host-user'
import { loftdPublicKeyCommand } from '../host-lifecycle/wsl-host-ssh-loftd-conflict'
import type { WslLoftdHostTarget } from './wsl-loftd-host-target'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { LOFTD_LAUNCHER_FILENAMES } from '../../../shared/remote-runtime/loftd-distribution/loftd-slot-entry-names'

const USER_MARKER = '__ORCA_WSL_USER__ '
const KEY_MARKER = '__ORCA_WSL_KEY__ '
const PEER_MARKER = '__ORCA_WSL_PEER__ '
// Every managed server's argv names its entry this way (orcad.js in a 1.7.x slot); the probe's own argv runs as this account.
const LOFTD_ARGV_PATTERN = LOFTD_LAUNCHER_FILENAMES.map(
  (launcher) => `*${quotePosixShell(`/${launcher} --json --bind `)}*`
).join(' | ')

/** Test seams: where the probe reads the process list, and the /proc it falls back to. */
type FactsSources = { processes: string; procRoot: string }

/**
 * `uid args` per process. Minimal distros ship no ps (#65477): there, read each process's
 * effective uid from /proc/<pid>/status and its argv from /proc/<pid>/cmdline.
 */
function procProcessesFunction(procRoot: string): string {
  return (
    `_loft_proc_processes() { for _loft_p in ${quotePosixShell(procRoot)}/[0-9]*; do _loft_u=; ` +
    'while read -r _loft_k _loft_r _loft_e _loft_rest; do ' +
    'if [ "$_loft_k" = Uid: ]; then _loft_u=$_loft_e; break; fi; ' +
    'done 2>/dev/null < "$_loft_p/status"; [ -n "$_loft_u" ] || continue; ' +
    'printf \'%s %s\\n\' "$_loft_u" "$(tr \'\\000\' \' \' 2>/dev/null < "$_loft_p/cmdline")"; done; };'
  )
}

const PROCESSES = '{ ps -eo uid=,args= 2>/dev/null || _loft_proc_processes; }'

/** Account and key lines, then the first other account running a managed orcad here, if any. */
export function wslAccountFactsCommand(sources: Partial<FactsSources> = {}): string {
  return [
    procProcessesFunction(sources.procRoot ?? '/proc'),
    `_loft_me=$(id -u); printf '${USER_MARKER}%s %s\\n' "$_loft_me" "$(id -un 2>/dev/null)";`,
    `printf '${KEY_MARKER}%s\\n' "$(${loftdPublicKeyCommand('$HOME')})";`,
    // Builtins only: minimal distros ship no awk (#65477).
    `_loft_peer=$(${sources.processes ?? PROCESSES} | while read -r _loft_uid _loft_args; do`,
    `[ "$_loft_uid" != "$_loft_me" ] || continue;`,
    `case "$_loft_uid $_loft_args" in (${LOFTD_ARGV_PATTERN}) printf %s "$_loft_uid"; break;; esac; done);`,
    `printf '${PEER_MARKER}%s %s\\n' "$_loft_peer" "$([ -n "$_loft_peer" ] && getent passwd "$_loft_peer" | cut -d: -f1)"`
  ].join(' ')
}

export const WSL_ACCOUNT_FACTS_COMMAND = wslAccountFactsCommand()

/** `name` is null when the account has no passwd entry, so nothing may pin it. */
export type WslLinuxAccount = { uid: string; name: string | null }

export type WslAccountFacts = {
  account?: WslLinuxAccount
  /** This account's orcad host key, or null when it has none yet. */
  ownKey?: string | null
  /** Another account whose managed orcad also runs in this distro (on its own port). */
  otherServerAccount?: WslLinuxAccount
}

function readAccount(line: string, marker: string): WslLinuxAccount | null | undefined {
  if (!line.startsWith(marker)) {
    return undefined
  }
  const [uid = '', name = ''] = line.slice(marker.length).trim().split(/\s+/)
  return /^\d+$/.test(uid) ? { uid, name: name || null } : null
}

/** Null when the lines aren't the command's two lines; otherwise whatever they proved. */
export function readWslAccountFacts(
  userLine: string,
  keyLine: string,
  peerLine: string
): WslAccountFacts | null {
  const account = readAccount(userLine, USER_MARKER)
  const peer = readAccount(peerLine, PEER_MARKER)
  if (account === undefined || peer === undefined || !keyLine.startsWith(KEY_MARKER)) {
    return null
  }
  const ownKey = keyLine.slice(KEY_MARKER.length).trim() || null
  return {
    ...(account ? { account, ownKey } : {}),
    ...(peer && peer.uid !== account?.uid ? { otherServerAccount: peer } : {})
  }
}

const warnedPeers = new Set<string>()

/** Each account's orcad binds its own port, so they coexist; say once that two run here. */
export function noteWslOtherAccountServer(distro: string, other: WslLinuxAccount): void {
  const key = `${distro}\0${other.uid}`
  if (!warnedPeers.has(key)) {
    warnedPeers.add(key)
    console.warn(
      `[wsl-hosts] ${distro} also runs Agent Loft’s server for the Linux user ${accountName(other)}; this host keeps its own account’s server and port.`
    )
  }
}

/** The distro's default account when the host is pinned to another; null when it's the same or unread. */
export async function readWslDefaultUserBesidePin(
  target: WslLoftdHostTarget,
  signal: AbortSignal
): Promise<string | null> {
  const pinned = pinnedWslHostLinuxUser(target.distro)
  if (!pinned) {
    return null
  }
  // Its own wsl.exe, unpinned: only the default user's shell can say who that is.
  const transport = createWslLoftdHostTransport({ target, user: null, commandLoops: false, signal })
  try {
    const name = (await execCommand(transport, 'id -un', { signal })).trim()
    return name && name !== pinned ? name : null
  } catch {
    return null
  } finally {
    transport.dispose()
  }
}

function accountName(account: WslLinuxAccount): string {
  return account.name ?? `uid ${account.uid}`
}

/** Final until the user's Connect: an unpinned host's default account isn't the paired server's. */
export class WslHostAccountChangedError extends LoftdHostUnsupportedError {
  readonly code = 'wsl_host_account_changed'
  constructor(
    readonly distro: string,
    readonly account: WslLinuxAccount
  ) {
    // Neutral: a reset identity looks the same; only Connect's search can tell the user changed.
    super(
      `The Agent Loft server for ${distro}’s default Linux user (${accountName(account)}) isn’t the one ` +
        'this desktop paired with. Click Connect to look for it under the distro’s other Linux ' +
        'users, or remove the WSL host and add it again to use this one.'
    )
    this.name = 'WslHostAccountChangedError'
  }
}

/** Final: no Linux user in the distro holds the paired server, so only a fresh Add helps. */
export class WslHostPairedAccountMissingError extends LoftdHostUnsupportedError {
  readonly code = 'wsl_host_paired_account_missing'
  constructor(distro: string) {
    super(
      `No Linux user in ${distro} runs the Agent Loft server this desktop paired with (it was ` +
        'reinstalled, its identity was reset, or Agent Loft couldn’t look as root). Remove the WSL host ' +
        'and add it again.'
    )
    this.name = 'WslHostPairedAccountMissingError'
  }
}
