// A committed move's snapshot is a full copy of the 1.7.x root, sealed credentials included, and no
// record names it. It is the only copy until the new server proves ready, so only readiness drops it.
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { loftdSnapshotsRoot } from '../host-state/loftd-snapshot-room'
import { isWindowsRemoteHost } from '../../ssh/remote-host/ssh-remote-platform'
import {
  execLoftdRemote,
  type LoftdRemoteExecTarget
} from '../install/loftd-remote-runtime-control'
import type { LoftdSlotOptions } from './loftd-recovery-slot'

const PRUNE_MARKER_SUFFIX = '.prune-when-ready'

/** Names the 1.7.x root beside the snapshot, so any later wake that reaches ready can drop it. */
export async function markCrossingSnapshotForPrune(
  onLegacyRoot: LoftdRemoteExecTarget & { userDataDir: string },
  snapshotDir: string
): Promise<void> {
  // A crossing moves a POSIX 1.7.x root; Windows hosts have no such snapshot.
  if (isWindowsRemoteHost(onLegacyRoot.host)) {
    return
  }
  const snapshot = quotePosixShell(snapshotDir)
  const marker = `${snapshotDir}${PRUNE_MARKER_SUFFIX}`
  const temp = quotePosixShell(`${marker}.tmp`)
  await execLoftdRemote(
    onLegacyRoot,
    `[ -d ${snapshot} ] || exit 0; printf '%s' ${quotePosixShell(onLegacyRoot.userDataDir)} > ${temp} && ` +
      `mv -f ${temp} ${quotePosixShell(marker)}`
  ).catch((error: unknown) => {
    console.warn(
      `[loftd] the committed move's snapshot was not marked for removal: ${String(error)}`
    )
  })
}

/** Call only once a server reports ready; keeps each snapshot whose 1.7.x root is still a folder. */
export async function prunePendingCrossingSnapshots(
  options: LoftdRemoteExecTarget & Pick<LoftdSlotOptions, 'host' | 'remoteHome' | 'hostLayout'>
): Promise<void> {
  if (isWindowsRemoteHost(options.host)) {
    return
  }
  const root = quotePosixShell(loftdSnapshotsRoot(options))
  await execLoftdRemote(
    options,
    `for m in ${root}/*${PRUNE_MARKER_SUFFIX}; do [ -f "$m" ] || continue; old=$(cat "$m"); ` +
      `if [ -n "$old" ] && { [ ! -d "$old" ] || [ -L "$old" ]; }; then ` +
      `rm -rf "\${m%${PRUNE_MARKER_SUFFIX}}" && rm -f "$m"; fi; done; :`
  ).catch((error: unknown) => {
    console.warn(`[loftd] the committed move's snapshot was kept: ${String(error)}`)
  })
}
