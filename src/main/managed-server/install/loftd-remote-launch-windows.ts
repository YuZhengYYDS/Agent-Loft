// Win32-OpenSSH kills session jobs; require native breakaway without WMI/PowerShell, then record PID plus creation time.
import {
  LOFTD_WINDOWS_BREAKAWAY_CONTRACT,
  parseWindowsBreakawayLaunchReport,
  WINDOWS_BREAKAWAY_ENV_FLAG,
  WINDOWS_BREAKAWAY_LAUNCH_FLAG,
  WINDOWS_BREAKAWAY_PROCESS_FILE_FLAG,
  WINDOWS_BREAKAWAY_STDERR_FLAG,
  WINDOWS_BREAKAWAY_STDERR_KEEP_PREVIOUS_FLAG,
  WINDOWS_BREAKAWAY_STDOUT_FLAG
} from '../../../shared/remote-runtime/loftd-lifecycle/windows-breakaway-launch'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  loftdWindowsNodeCommandLine,
  loftdWindowsSlotOpCommand,
  readLoftdWindowsEncodedAnswer
} from './loftd-remote-windows-node'
import {
  LOFTD_WINDOWS_ENTRY_MARKER,
  LOFTD_WINDOWS_RUNTIME_MARKER
} from '../host-state/loftd-windows-host-script'
import {
  ORCAD_LOG_FILENAME,
  LOFTD_READINESS_FILENAME,
  LOFTD_WINDOWS_PROCESS_FILENAME
} from './loftd-remote-host-support'
import { withLegacyLoftdLaunchEnv } from '../../../shared/loft-env'
import { loftdManagedLaunchEnv, type LoftdLaunchSpec } from './loftd-remote-launch'
import { LOFTD_WINDOWS_LAUNCH_REFUSED_CODE } from '../../loftd/diagnostics/loftd-host-unavailable'
import {
  LEGACY_LOFTD_ARGS_FLAG,
  LEGACY_SERVER_LAUNCHER_FILE
} from '../../../shared/legacy/orca-persisted-names'

export class LoftdWindowsLaunchRefusedError extends Error {
  readonly code = LOFTD_WINDOWS_LAUNCH_REFUSED_CODE
  constructor(reason: string) {
    super(
      `The Windows host refused to start orcad outside the SSH session (${reason}). orcad needs ` +
        'a job that allows breakaway and a slot with the process-tree launcher; it never falls ' +
        'back to WMI.'
    )
    this.name = 'LoftdWindowsLaunchRefusedError'
  }
}

/** The launcher reported that it could not start loftd. */
export class LoftdWindowsLaunchFailedError extends Error {
  constructor(detail: string) {
    super(`orcad's Windows launcher did not start the candidate: ${detail}.`)
    this.name = 'LoftdWindowsLaunchFailedError'
  }
}

/** Resolve pinned slot runtime and remove stale instance-stop intent before launch. */
export function windowsLoftdLaunchRuntimeCommand(
  host: RemoteHostPlatform,
  slotDir: string
): string {
  return loftdWindowsSlotOpCommand(host, slotDir, 'slot-runtime', [slotDir, 'clear-stop-request'])
}

export function readWindowsLoftdSlotRuntime(output: string): string {
  const runtime = readLoftdWindowsEncodedAnswer(output, LOFTD_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this orcad slot needs.')
  }
  return runtime
}

/** Older host scripts omit entry, implying the legacy single-file launcher. */
export function readWindowsLoftdSlotEntry(
  output: string,
  host: RemoteHostPlatform,
  slotDir: string
): string {
  return (
    readLoftdWindowsEncodedAnswer(output, LOFTD_WINDOWS_ENTRY_MARKER) ??
    joinRemotePath(host, slotDir, LEGACY_SERVER_LAUNCHER_FILE)
  )
}

export function windowsLoftdLaunchCommand(
  host: RemoteHostPlatform,
  spec: LoftdLaunchSpec,
  slotRuntime: string,
  slotEntry = joinRemotePath(host, spec.remoteInstallDir, LEGACY_SERVER_LAUNCHER_FILE)
): string {
  const dir = spec.remoteInstallDir
  return loftdWindowsNodeCommandLine(slotRuntime, [
    ...(slotEntry ? [slotEntry] : []),
    WINDOWS_BREAKAWAY_LAUNCH_FLAG,
    // CREATE_ALWAYS removes stale readiness before the launcher returns.
    WINDOWS_BREAKAWAY_STDOUT_FLAG,
    joinRemotePath(host, dir, LOFTD_READINESS_FILENAME),
    WINDOWS_BREAKAWAY_STDERR_FLAG,
    joinRemotePath(host, dir, ORCAD_LOG_FILENAME),
    // Preserve previous stderr for crash diagnosis across restart.
    WINDOWS_BREAKAWAY_STDERR_KEEP_PREVIOUS_FLAG,
    WINDOWS_BREAKAWAY_PROCESS_FILE_FLAG,
    joinRemotePath(host, dir, LOFTD_WINDOWS_PROCESS_FILENAME),
    WINDOWS_BREAKAWAY_ENV_FLAG,
    `AGENT_LOFT_VERSION=${spec.fullVersion}`,
    ...withLegacyLoftdLaunchEnv([['AGENT_LOFT_USER_DATA', spec.userDataDir]]).flatMap(
      ([name, value]) => [WINDOWS_BREAKAWAY_ENV_FLAG, `${name}=${value}`]
    ),
    ...loftdManagedLaunchEnv(spec).flatMap(([name, value]) => [
      WINDOWS_BREAKAWAY_ENV_FLAG,
      `${name}=${value}`
    ]),
    LEGACY_LOFTD_ARGS_FLAG,
    '--json',
    '--bind',
    spec.bindHost,
    '--port',
    String(spec.port)
  ])
}

export function hasWindowsLoftdLaunchReport(output: string): boolean {
  return parseWindowsBreakawayLaunchReport(LOFTD_WINDOWS_BREAKAWAY_CONTRACT, output) !== null
}

/** Return launched PID or surface native-breakaway refusal/failure. */
export function readWindowsLoftdLaunchReport(output: string): number {
  const report = parseWindowsBreakawayLaunchReport(LOFTD_WINDOWS_BREAKAWAY_CONTRACT, output)
  if (report?.method === 'breakaway') {
    return report.pid
  }
  if (report?.method === 'unavailable') {
    throw new LoftdWindowsLaunchRefusedError(
      report.step ? `${report.reason} at ${report.step}` : report.reason
    )
  }
  if (report?.method === 'failed') {
    throw new LoftdWindowsLaunchFailedError(
      `${report.reason}${report.step ? ` at ${report.step}` : ''} (code ${String(report.code ?? 0)})`
    )
  }
  throw new Error("orcad's Windows launcher did not start the candidate: no launch report.")
}
