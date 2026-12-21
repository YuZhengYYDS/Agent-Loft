import {
  LEGACY_LOFTD_SLOT_ENTRY_NAMES,
  LOFTD_SLOT_ENTRY_NAMES
} from '../../../shared/remote-runtime/loftd-distribution/loftd-slot-entry-names'
import { LOFTD_BUILD_HASH_FILENAME } from '../../../shared/remote-runtime/loftd-distribution/loftd-build-identity'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { execLoftdRemote, type LoftdRemoteExecTarget } from './loftd-remote-runtime-control'
import { loftdWindowsSlotOpCommand } from './loftd-remote-windows-node'
import { remoteSha256Command } from './remote-sha256-command'
import { ORCAD_BUILD_HASH_MARKER as BUILD_HASH_MARKER } from '../host-state/loftd-windows-host-script'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

export async function readRemoteLoftdBuildHash(
  target: LoftdRemoteExecTarget,
  remoteInstallDir: string
): Promise<string> {
  const output = await execLoftdRemote(
    target,
    remoteLoftdBuildHashCommand(target.host, remoteInstallDir)
  )
  const match = output.match(new RegExp(`${BUILD_HASH_MARKER}\\s+([a-fA-F0-9]{16})`, 'u'))
  if (!match?.[1]) {
    throw new Error('Could not verify the installed orcad build hash.')
  }
  return match[1].toLowerCase()
}

export function remoteLoftdBuildHashCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  if (isWindowsRemoteHost(host)) {
    return loftdWindowsSlotOpCommand(host, remoteInstallDir, 'build-hash', [
      joinRemotePath(host, remoteInstallDir, LOFTD_SLOT_ENTRY_NAMES.launcher)
    ])
  }
  const buildHashPath = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, LOFTD_BUILD_HASH_FILENAME)
  )
  const standalonePath = quotePosixShell(joinRemotePath(host, remoteInstallDir, 'orcad'))
  const path = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, LOFTD_SLOT_ENTRY_NAMES.launcher)
  )
  const legacyPath = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, LEGACY_LOFTD_SLOT_ENTRY_NAMES.launcher)
  )
  // Prefer precomputed `.build-hash` for standalone Bun slots (avoids hashing a ~95 MB binary over SSH);
  // fall back to sha256sum/shasum on the launcher or standalone executable.
  return [
    `if [ -f ${standalonePath} ] && [ -r ${buildHashPath} ]; then`,
    `loft_hash=$(tr -d '\\r\\n' < ${buildHashPath});`,
    `case "$loft_hash" in [0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]) printf '%s %s\\n' ${quotePosixShell(BUILD_HASH_MARKER)} "$loft_hash"; exit 0;; esac; fi;`,
    `if [ -f ${standalonePath} ] && [ -r ${standalonePath} ]; then loft_target=${standalonePath};`,
    `elif [ -f ${path} ] && [ -r ${path} ]; then loft_target=${path};`,
    `elif [ -f ${legacyPath} ] && [ -r ${legacyPath} ]; then loft_target=${legacyPath}; else exit 1; fi;`,
    `loft_hash=$(${remoteSha256Command('"$loft_target"')});`,
    `case "$loft_hash" in [0-9a-fA-F][0-9a-fA-F]*) printf '%s %.16s\\n' ${quotePosixShell(BUILD_HASH_MARKER)} "$loft_hash";; esac`
  ].join(' ')
}
