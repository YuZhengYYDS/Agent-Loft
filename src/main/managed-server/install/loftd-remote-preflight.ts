import { randomUUID } from 'node:crypto'
import { LOFTD_NODE_RUNTIME_IDENTITY } from '../../../shared/remote-runtime/loftd-distribution/loftd-node-runtime-identity'
import { ORCAD_NODE_RUNTIME_MARKER_FILENAME } from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import { ORCAD_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/loftd-distribution/loftd-standalone-executable'
import {
  LOFTD_PROFILE_PREFLIGHT_FLAG,
  LOFTD_PROFILE_PREFLIGHT_TIMEOUT_MS,
  ORCAD_RECORD_STARTUP_QUALIFICATION_ENV,
  parseLoftdProfilePreflight,
  type LoftdPreflightRuntimeIdentity,
  type LoftdProfilePreflightResponse
} from '../../../shared/remote-runtime/loftd-distribution/loftd-profile-preflight'
import { assertPosixLoftdHost } from './loftd-remote-host-support'
import {
  loftdWindowsNodeCommandLine,
  loftdWindowsSlotOpCommand,
  readLoftdWindowsEncodedAnswer
} from './loftd-remote-windows-node'
import { readWindowsLoftdSlotEntry } from './loftd-remote-launch-windows'
import { LOFTD_WINDOWS_RUNTIME_MARKER } from '../host-state/loftd-windows-host-script'
import { loftdNodeSlotRuntimeCommand, selectLoftdSlotEntryCommand } from './loftd-remote-runtime'
import { execCommand, isSshCommandExitError } from '../../ssh/remote-exec/remote-exec-command'
import { SYSTEM_SSH_TRANSPORT_EXIT_CODE } from '../../ssh/system-transport/system-ssh-operation-lifecycle'
import { errorMessage } from '../../../shared/errors/error-message'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import type { LoftdHostTransport } from './loftd-host-transport'

/** The preflight timed out or lost its channel before the host answered, so it proves nothing about the host. */
export class LoftdPreflightUnansweredError extends Error {
  constructor(cause: unknown) {
    super(errorMessage(cause), { cause })
    this.name = 'LoftdPreflightUnansweredError'
  }
}

export function loftdProfilePreflightCommand(
  host: RemoteHostPlatform,
  directory: string,
  nonce: string,
  probeDaemonsUnder?: string,
  recordStartupQualification = false
): string {
  assertPosixLoftdHost(host)
  const standalone = quotePosixShell(
    joinRemotePath(host, directory, ORCAD_STANDALONE_POSIX_EXECUTABLE)
  )
  // New candidates use either a standalone binary or pinned Node; host Node fallback could mask an incomplete slot.
  const marker = quotePosixShell(
    joinRemotePath(host, directory, ORCAD_NODE_RUNTIME_MARKER_FILENAME)
  )
  const launch = [
    'AGENT_LOFT_BACKGROUND_LAUNCH=1',
    ...(recordStartupQualification ? [`${ORCAD_RECORD_STARTUP_QUALIFICATION_ENV}=1`] : []),
    '"$loftd_runtime"',
    '${loftd_entry:+"$loftd_entry"}',
    LOFTD_PROFILE_PREFLIGHT_FLAG,
    quotePosixShell(nonce),
    ...(probeDaemonsUnder === undefined ? [] : [quotePosixShell(probeDaemonsUnder)])
  ].join(' ')
  return (
    `if [ -x ${standalone} ]; then loftd_runtime=${standalone}; loftd_entry=; ` +
    `elif [ -e ${marker} ]; then ${loftdNodeSlotRuntimeCommand(host, directory)}${selectLoftdSlotEntryCommand(host, directory)}; ` +
    `else exit 78; fi; unset BUN_BE_BUN BUN_OPTIONS; ${launch}`
  )
}

/** Qualify the candidate; given the served data root, it also names the daemon generations alive there. */
export async function preflightInstalledLoftd(options: {
  conn: LoftdHostTransport
  host: RemoteHostPlatform
  remoteInstallDir: string
  probeDaemonsUnder?: string
  /** POSIX only: the candidate records its startup qualification once its full check passes. */
  recordStartupQualification?: boolean
  fullVersion: string
  /** Override for cross-version updates whose bundled Node differs from the running build's pin. */
  expectedRuntimeIdentity?: LoftdPreflightRuntimeIdentity
  signal?: AbortSignal
}): Promise<LoftdProfilePreflightResponse> {
  const nonce = randomUUID()
  const command = isWindowsRemoteHost(options.host)
    ? await windowsLoftdProfilePreflightCommand(options, nonce)
    : loftdProfilePreflightCommand(
        options.host,
        options.remoteInstallDir,
        nonce,
        options.probeDaemonsUnder,
        options.recordStartupQualification
      )
  const output = await execPreflightCommand(options.conn, command, {
    signal: options.signal,
    timeoutMs: LOFTD_PROFILE_PREFLIGHT_TIMEOUT_MS,
    wrapCommand: !isWindowsRemoteHost(options.host)
  })
  return parseLoftdProfilePreflight(
    output,
    nonce,
    options.expectedRuntimeIdentity ?? [
      LOFTD_NODE_RUNTIME_IDENTITY,
      { runtime: 'bun', runtimeVersion: '*' }
    ],
    options.fullVersion
  )
}

async function execPreflightCommand(
  conn: LoftdHostTransport,
  command: string,
  options: NonNullable<Parameters<typeof execCommand>[2]>
): Promise<string> {
  const systemSsh = conn.usesSystemSshTransport?.() === true
  try {
    return await execCommand(conn, command, options)
  } catch (error) {
    // Only the remote command's own exit is the host's answer; OpenSSH exits 255 for itself.
    const hostExited =
      isSshCommandExitError(error) &&
      !(systemSsh && error.exitCode === SYSTEM_SSH_TRANSPORT_EXIT_CODE)
    if (hostExited || options.signal?.aborted) {
      throw error
    }
    throw new LoftdPreflightUnansweredError(error)
  }
}

// Windows uses plain argv; loftd opens no window and needs no background-launch environment.
async function windowsLoftdProfilePreflightCommand(
  options: {
    conn: LoftdHostTransport
    host: RemoteHostPlatform
    remoteInstallDir: string
    probeDaemonsUnder?: string
    signal?: AbortSignal
  },
  nonce: string
): Promise<string> {
  const { host, remoteInstallDir } = options
  const slotAnswer = await execPreflightCommand(
    options.conn,
    loftdWindowsSlotOpCommand(host, remoteInstallDir, 'slot-runtime', [remoteInstallDir]),
    { signal: options.signal, wrapCommand: false }
  )
  const runtime = readLoftdWindowsEncodedAnswer(slotAnswer, LOFTD_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this orcad slot needs.')
  }
  const slotEntry = readWindowsLoftdSlotEntry(slotAnswer, host, remoteInstallDir)
  return loftdWindowsNodeCommandLine(runtime, [
    ...(slotEntry ? [slotEntry] : []),
    LOFTD_PROFILE_PREFLIGHT_FLAG,
    nonce,
    ...(options.probeDaemonsUnder === undefined ? [] : [options.probeDaemonsUnder])
  ])
}
