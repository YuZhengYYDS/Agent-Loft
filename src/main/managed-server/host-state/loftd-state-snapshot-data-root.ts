// A 1.7.x root a 1.8.0 candidate is verified on is snapshotted whole, since the candidate may rewrite any of it.
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { ORCAD_STATE_RESTORE_STAGE_DIRNAME } from './loftd-state-snapshot-members'

export type LoftdSnapshotScope = 'members' | 'data-root'

/**
 * Sets `$members` to every top-level entry of `$root` but daemon/, logs/, sockets and the restore
 * stage: a 1.8.0 candidate verified on a 1.7.x root may rewrite any of them.
 */
export function dataRootMembersScript(onUnsafeName: string): string {
  return [
    'members=; for p in "$root"/* "$root"/.[!.]* "$root"/..?*; do',
    '{ [ -e "$p" ] || [ -L "$p" ]; } || continue; [ -S "$p" ] && continue; m=${p##*/};',
    `case "$m" in (daemon|logs|${ORCAD_STATE_RESTORE_STAGE_DIRNAME}) continue;; esac;`,
    `case "$m" in (*[!A-Za-z0-9._-]*) ${onUnsafeName};; esac;`,
    'members="$members $m"; done;'
  ].join(' ')
}

export function rejectWindowsDataRootScope(scope: LoftdSnapshotScope): void {
  if (scope === 'data-root') {
    throw new Error('A whole data-root snapshot is not supported on Windows hosts.')
  }
}

/** Every entry of `$root` but daemon/, logs/ and the stage; sockets belong to stopped servers. */
export function removeDataRootEntriesCommand(): string {
  return [
    '[ -n "$ok" ] && for p in "$root"/* "$root"/.[!.]* "$root"/..?*; do',
    '{ [ -e "$p" ] || [ -L "$p" ]; } || continue;',
    `case "\${p##*/}" in (daemon|logs|${ORCAD_STATE_RESTORE_STAGE_DIRNAME}) continue;; esac;`,
    'rm -rf "$p" || { ok=; break; }; done;'
  ].join(' ')
}

/** Put the root back exactly as captured: what the candidate added is removed, daemon/ and logs/ stay. */
export function restoreDataRootScript(
  host: RemoteHostPlatform,
  userDataDir: string,
  snapshotDir: string
): string {
  return [
    `root=${quotePosixShell(userDataDir)};`,
    `archive=${quotePosixShell(joinRemotePath(host, snapshotDir, 'state.tar'))};`,
    `stage="$root"/${ORCAD_STATE_RESTORE_STAGE_DIRNAME};`,
    'test -f "$archive" || { echo MISSING; exit 0; };',
    'umask 077; test -d "$root" || mkdir -p "$root";',
    'rm -rf "$stage"; mkdir -p "$stage" || { echo FAILED; exit 0; };',
    'tar -C "$stage" -xf "$archive" 2>/dev/null || { rm -rf "$stage"; echo FAILED; exit 0; };',
    'ok=1;',
    removeDataRootEntriesCommand(),
    '[ -n "$ok" ] && for p in "$stage"/* "$stage"/.[!.]* "$stage"/..?*; do',
    '{ [ -e "$p" ] || [ -L "$p" ]; } || continue;',
    'mv "$p" "$root/${p##*/}" || { ok=; break; }; done;',
    'if [ -n "$ok" ]; then rm -rf "$stage"; echo RESTORED; else echo FAILED; fi'
  ].join(' ')
}
