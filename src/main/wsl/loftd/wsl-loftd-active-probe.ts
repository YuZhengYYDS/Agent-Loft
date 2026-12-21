/**
 * WSL reads an active slot's liveness, readiness and pid in one guest command; SSH keeps
 * `probeActiveLoftdReadiness`'s separate reads. The answers are judged exactly as those are.
 */
import type { LoftdHostTarget } from '../../managed-server/install/loftd-host-transport'
import type { LoftdRemoteContext } from '../../managed-server/install/loftd-remote-context'
import { loftdLivenessProbeCommand } from '../../managed-server/install/loftd-remote-launch'
import { readLoftdReadinessNowCommand } from '../../managed-server/install/loftd-remote-readiness-wait'
import { execLoftdRemote } from '../../managed-server/install/loftd-remote-runtime-control'
import { ORCAD_PID_FILENAME } from '../../managed-server/install/loftd-remote-host-support'
import { managedLoftdInstallDir } from '../../managed-server/lifecycle/loftd-managed-runtime-context'
import {
  activeLoftdReadinessFromOutput,
  assertActiveLoftdLive,
  LoftdActiveReadinessError
} from '../../managed-server/activation/loftd-active-readiness'
import { computeLocalLoftdBuildHash } from '../../managed-server/install/loftd-local-build-hash'
import type { ServeReadiness } from '../../server/serve-readiness'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { ORCAD_WSL_HOST_ENV } from '../../../shared/remote-runtime/serve-supervisor/loftd-server-launch-env'
import { LEGACY_LOFTD_LAUNCH_ENV_NAMES } from '../../../shared/legacy/orca-persisted-names'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'

const SECTION_END = '__ORCA_WSL_ACTIVE_PROBE_END__'
const WSL_HOST_LAUNCH = '__ORCA_WSL_HOST_LAUNCH__'
const OTHER_LAUNCH = '__ORCA_OTHER_LAUNCH__'

/**
 * How the serving loftd was started: by a WSL host (it carries the marker), some other way
 * (usually an SSH host pointed at the distro, #43632), or unknown when its environment is unreadable.
 */
export type WslLoftdLaunchMode = 'wsl-host' | 'other' | 'unknown'

type WslContext = LoftdRemoteContext<LoftdHostTarget>

function pidFile(context: WslContext, fullVersion: string): string {
  return quotePosixShell(
    joinRemotePath(context.host, managedLoftdInstallDir(context, fullVersion), ORCAD_PID_FILENAME)
  )
}

function pidCommand(context: WslContext, fullVersion: string): string {
  return `cat ${pidFile(context, fullVersion)} 2>/dev/null || true`
}

/**
 * The readiness file says nothing of the launch, so read the process's own environment. An
 * unreadable or empty one (another user's process, a kernel thread) prints nothing: unknown.
 */
function launchModeCommand(context: WslContext, fullVersion: string): string {
  return (
    `loftd_lp=$(cat ${pidFile(context, fullVersion)} 2>/dev/null); case "$loftd_lp" in "" | *[!0-9]*) ;; ` +
    `*) loftd_le=$(tr '\\0' '\\n' 2>/dev/null < "/proc/$loftd_lp/environ"); ` +
    `if [ -n "$loftd_le" ]; then if printf '%s\\n' "$loftd_le" | ` +
    `${WSL_HOST_MARKER_GREP}; then echo ${WSL_HOST_LAUNCH}; ` +
    `else echo ${OTHER_LAUNCH}; fi; fi;; esac`
  )
}

/** Reads stdin; a 1.7.x server carries the old marker spelling. */
export const WSL_HOST_MARKER_GREP = `grep -qxF ${[
  ORCAD_WSL_HOST_ENV,
  LEGACY_LOFTD_LAUNCH_ENV_NAMES[ORCAD_WSL_HOST_ENV]
]
  .map((name) => `-e ${quotePosixShell(`${name}=1`)}`)
  .join(' ')}`

function parseLaunchMode(output: string): WslLoftdLaunchMode {
  // A pid file without its newline runs the pid and the answer together.
  return output.includes(WSL_HOST_LAUNCH)
    ? 'wsl-host'
    : output.includes(OTHER_LAUNCH)
      ? 'other'
      : 'unknown'
}

function parsePid(output: string): number | null {
  const pid = Number.parseInt(output, 10)
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

export async function readWslLoftdPid(
  context: WslContext,
  fullVersion: string,
  signal?: AbortSignal
): Promise<number | null> {
  return parsePid(
    await execCommand(context.connection, pidCommand(context, fullVersion), { signal })
  )
}

/** Each section ends with a marker on its own line; the newline before it is the probe's own. */
export function wslLoftdActiveProbeCommand(context: WslContext, fullVersion: string): string {
  const installDir = managedLoftdInstallDir(context, fullVersion)
  const end = `printf '\\n%s\\n' ${SECTION_END}`
  return [
    loftdLivenessProbeCommand(context.host, installDir),
    end,
    readLoftdReadinessNowCommand(context.host, installDir),
    end,
    pidCommand(context, fullVersion),
    // Same section as the pid: parsePid reads only its first number.
    launchModeCommand(context, fullVersion)
  ].join('\n')
}

export async function probeWslActiveLoftd(
  context: WslContext,
  localLoftdDir: string,
  fullVersion: string,
  signal?: AbortSignal
): Promise<{ readiness: ServeReadiness; pid: number | null; launch: WslLoftdLaunchMode }> {
  const output = await execLoftdRemote(
    { conn: context.connection, host: context.host, signal },
    wslLoftdActiveProbeCommand(context, fullVersion)
  )
  const sections = output.split(`\n${SECTION_END}\n`)
  if (sections.length !== 3) {
    throw new LoftdActiveReadinessError(
      'unverifiable',
      `orcad ${fullVersion} process state is unverifiable.`
    )
  }
  const [liveness = '', readiness = '', pid = ''] = sections
  const expectation = { buildHash: computeLocalLoftdBuildHash(localLoftdDir), fullVersion }
  assertActiveLoftdLive(liveness, expectation)
  return {
    readiness: activeLoftdReadinessFromOutput(context.host, readiness, expectation),
    pid: parsePid(pid),
    launch: parseLaunchMode(pid)
  }
}
