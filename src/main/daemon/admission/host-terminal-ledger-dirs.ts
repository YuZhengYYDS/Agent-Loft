import { lstatSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'
import { LEGACY_HOST_TERMINAL_LEDGER_DIR } from '../../../shared/legacy/orca-persisted-names'
import { LOFT_DAEMON_NAMES } from '../../../shared/loft-persisted-names'
import { SHORT_DAEMON_SOCKET_DIR_PREFIX } from '../endpoint/publication/daemon-socket-endpoint-path'
import { daemonUsesLoftNames } from '../protocol/daemon-name-generation'

function hostTerminalLedgerDir(
  loftNames: boolean,
  platform: NodeJS.Platform,
  uid: number | undefined
): string | null {
  if (platform === 'win32') {
    return join(
      tmpdir(),
      loftNames ? LOFT_DAEMON_NAMES.hostTerminalLedgerDir : LEGACY_HOST_TERMINAL_LEDGER_DIR
    )
  }
  const prefix = loftNames ? LOFT_DAEMON_NAMES.shortLedgerDirPrefix : SHORT_DAEMON_SOCKET_DIR_PREFIX
  // Network-mounted home directories can span hosts; the ledger must stay machine-local.
  return uid === undefined ? null : posix.join(`${prefix}${uid}`, 'terminals')
}

/** Share counts across this user's profiles on this machine. */
export function defaultHostTerminalLedgerDir(
  platform: NodeJS.Platform = process.platform,
  uid: number | undefined = process.getuid?.(),
  protocolVersion?: number
): string | null {
  return hostTerminalLedgerDir(daemonUsesLoftNames(protocolVersion), platform, uid)
}

/** The other name's ledger: daemons of older or newer builds publish their shares there. */
export function defaultHostTerminalLedgerPeerDirs(
  platform: NodeJS.Platform = process.platform,
  uid: number | undefined = process.getuid?.(),
  protocolVersion?: number
): string[] {
  const dir = hostTerminalLedgerDir(!daemonUsesLoftNames(protocolVersion), platform, uid)
  return dir === null ? [] : [dir]
}

/** Read another build's ledger only if this user alone could have written it. */
export function isReadablePeerDir(
  dir: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  try {
    const info = lstatSync(dir)
    const uid = process.getuid?.()
    return (
      info.isDirectory() &&
      (platform === 'win32' || uid === undefined || (info.uid === uid && (info.mode & 0o077) === 0))
    )
  } catch {
    return false
  }
}
