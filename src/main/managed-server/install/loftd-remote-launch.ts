// Redirect detached candidate stdout to its version directory so readiness does not hold SSH open.
import type { LoftdLaunchEnvEntry } from './loftd-host-transport'
import {
  LEGACY_LOFTD_SLOT_ENTRY_NAMES,
  LOFTD_SLOT_ENTRY_NAMES
} from '../../../shared/remote-runtime/loftd-distribution/loftd-slot-entry-names'
import { ORCAD_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/loftd-distribution/loftd-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  remoteBasename,
  remoteDirname,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import { LOFTD_REMOTE_DIR } from './remote-install-root'
import { ORCAD_WSL_HOST_ENV } from '../../../shared/remote-runtime/serve-supervisor/loftd-server-launch-env'
import {
  assertPosixLoftdHost as assertPosixHost,
  ORCAD_LOG_FILENAME,
  ORCAD_PID_FILENAME,
  ORCAD_LAUNCH_MACHINE_COMMAND,
  ORCAD_PID_MACHINE_FILENAME,
  LOFTD_READINESS_FILENAME,
  ORCAD_READINESS_MAX_BYTES,
  posixProcessAliveShellFunction,
  posixProcessArgsShellFunction
} from './loftd-remote-host-support'
import {
  posixSlotProcessScanShellFunction,
  writeLoftdPidAtomicallyCommand
} from './loftd-remote-pid-marker'
import type { ServeReadiness } from '../../server/serve-readiness'
import { selectLoftdSlotRuntimeCommand } from './loftd-remote-runtime'
import { LOFTD_STOP_REQUEST_FILENAME } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'
import { loftdWindowsSlotOpCommand } from './loftd-remote-windows-node'
import {
  captureLoftdLaunchSshSessionCommand,
  recordsLoftdLaunchSshSession,
  writeLoftdLaunchSshSessionCommand
} from './loftd-launch-ssh-session'
import {
  LOFTD_E2E_IDLE_TIMEOUT_ENV,
  readLoftdE2EIdleTimeoutMs
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-idle-exit'
import { LOFTD_MANAGED_ACTIVATION_ROOT_ENV } from '../../../shared/remote-runtime/serve-supervisor/loftd-managed-launch-env'
import { withLegacyLoftdLaunchEnv } from '../../../shared/loft-env'
import { isServerReadyType } from '../../../shared/remote-runtime/protocol/loft-wire-names'

export type LoftdLaunchSpec = {
  remoteInstallDir: string
  nodePath: string
  fullVersion: string
  /** Shared across versions; rollback requires a snapshot. */
  userDataDir: string
  bindHost: string
  port: number
  /** Shared activation fence; managed SSH launches may idle out. */
  activationRoot: string
}

/** Older loftd versions ignore these launch variables. */
export function loftdManagedLaunchEnv(
  spec: LoftdLaunchSpec,
  env: NodeJS.ProcessEnv = process.env
): [string, string][] {
  const e2eTimeout = readLoftdE2EIdleTimeoutMs(env)
  return withLegacyLoftdLaunchEnv([
    [LOFTD_MANAGED_ACTIVATION_ROOT_ENV, spec.activationRoot],
    ...(e2eTimeout === null
      ? []
      : [[LOFTD_E2E_IDLE_TIMEOUT_ENV, String(e2eTimeout)] as [string, string]])
  ])
}

/** WSL without systemd kills nohup children with wsl.exe --exec; use a separate session. */
export type LoftdLaunchDetach = 'nohup' | 'setsid'

const ORCAD_SETSID_PID_WAIT_TRIES = 100

/** Halving V8's 16 MB semi-spaces saves ~30 MB idle RSS; a CLI flag because the heap cannot be resized later. */
export const LOFTD_RUNTIME_V8_FLAGS = '--max-semi-space-size=8'

/** Pass bind explicitly so launch policy cannot change with installed-version defaults. */
export function loftdLaunchCommand(
  host: RemoteHostPlatform,
  spec: LoftdLaunchSpec,
  detach: LoftdLaunchDetach = 'nohup',
  hostEnv: readonly LoftdLaunchEnvEntry[] = []
): string {
  assertPosixHost(host)
  const dir = quotePosixShell(spec.remoteInstallDir)
  // Relative artifact paths reduce command size; every use follows the same-shell cd.
  const readiness = quotePosixShell(LOFTD_READINESS_FILENAME)
  const log = quotePosixShell(ORCAD_LOG_FILENAME)
  // PID writes run outside nohup’s backgrounded cd; reuse one absolute path to stay within command budgets.
  const pidFile = '"$loftd_pid"'
  // Liveness matches runtime argv against the absolute entry or standalone binary path.
  const entry = quotePosixShell(
    joinRemotePath(host, spec.remoteInstallDir, LOFTD_SLOT_ENTRY_NAMES.launcher)
  )
  // A 1.7.x incumbent or rollback slot still names its launcher orcad.js.
  const legacyEntry = quotePosixShell(
    joinRemotePath(host, spec.remoteInstallDir, LEGACY_LOFTD_SLOT_ENTRY_NAMES.launcher)
  )
  const standalone = quotePosixShell(
    joinRemotePath(host, spec.remoteInstallDir, ORCAD_STANDALONE_POSIX_EXECUTABLE)
  )
  const baseDir = remoteDirname(spec.remoteInstallDir, host)
  // Tighten only the managed root, never an unrelated custom-slot parent.
  const privateDirs = [
    ...(remoteBasename(baseDir, host) === LOFTD_REMOTE_DIR ? [baseDir] : []),
    spec.remoteInstallDir
  ]
  // Capture in the launching shell; detached subshell variables do not return here.
  const recordSession = detach === 'nohup' && recordsLoftdLaunchSshSession(host)
  const launchEnv = [
    `AGENT_LOFT_VERSION=${quotePosixShell(spec.fullVersion)}`,
    ...withLegacyLoftdLaunchEnv([['AGENT_LOFT_USER_DATA', spec.userDataDir]]).map(
      ([name, value]) => `${name}=${quotePosixShell(value)}`
    ),
    ...loftdManagedLaunchEnv(spec).map(([name, value]) => `${name}=${quotePosixShell(value)}`)
  ]
  return [
    `loftd_pid=${quotePosixShell(joinRemotePath(host, spec.remoteInstallDir, ORCAD_PID_FILENAME))};`,
    // Record the launching machine before detaching; absent boot identity leaves it unverified.
    `{ ${ORCAD_LAUNCH_MACHINE_COMMAND};}>"$loftd_pid${ORCAD_PID_MACHINE_FILENAME.slice(ORCAD_PID_FILENAME.length)}" 2>/dev/null;`,
    ...(recordSession ? [captureLoftdLaunchSshSessionCommand()] : []),
    // Preserve login umask for daemon children creating user files.
    'loftd_login_umask=$(umask);',
    // Pairing-token artifacts need umask 077 from creation; semicolon also covers the external PID write.
    'umask 077;',
    // A failed write must not leave the previous run's PID to be judged instead (#51014). Not in the
    // && chain: nohup backgrounds that whole chain, where this would race the PID write below.
    `rm -f ${pidFile};`,
    // Tighten existing artifacts best-effort; umask cannot repair their modes.
    `{ chmod 700 ${privateDirs.map(quotePosixShell).join(' ')} 2>/dev/null || :; } &&`,
    `cd ${dir} &&`,
    `${selectLoftdSlotRuntimeCommand(host, spec.remoteInstallDir, spec.nodePath)} &&`,
    `if [ -x ${standalone} ]; then loftd_launch_entry=; loftd_launch_v8_flags=; else loftd_launch_entry=${entry}; [ -f "$loftd_launch_entry" ] || loftd_launch_entry=${legacyEntry}; loftd_launch_v8_flags=${quotePosixShell(LOFTD_RUNTIME_V8_FLAGS)}; fi &&`,
    // Truncate so relaunch cannot activate on the previous process’s readiness.
    `: > ${readiness} &&`,
    // Required: truncating redirects retain old file modes.
    `chmod 600 ${readiness} &&`,
    `{ chmod 600 ${pidFile} ${log} 2>/dev/null || :; } &&`,
    `rm -f ${quotePosixShell(LOFTD_STOP_REQUEST_FILENAME)} &&`,
    ...(detach === 'setsid'
      ? setsidLaunchTail(spec, readiness, log, pidFile, launchEnv, hostEnv)
      : [
          // Open redirects under 077 before restoring daemon login umask.
          `{ umask "$loftd_login_umask" && ${PRESERVE_STRIPPED_BUN_CA_POLICY_SH} && unset BUN_BE_BUN BUN_OPTIONS &&`,
          ...launchEnv,
          // exec keeps $! equal to runtime PID; in-place launcher loading also preserves older clients’ argv checks.
          'exec nohup "$loftd_runtime" $loftd_runtime_flags $loftd_launch_v8_flags ${loftd_launch_entry:+"$loftd_launch_entry"}',
          `--json --bind ${quotePosixShell(spec.bindHost)} --port ${String(spec.port)};`,
          `} > ${readiness} 2>> ${log} < /dev/null &`,
          `${writeLoftdPidAtomicallyCommand('$!', '$loftd_pid')} &&`,
          ...(recordSession
            ? [`${writeLoftdLaunchSshSessionCommand(host, spec.userDataDir)} &&`]
            : []),
          `cat ${pidFile}`
        ])
  ].join(' ')
}

// Any stripped BUN_OPTIONS sets the boolean skip signal without shell flag matching.
const PRESERVE_STRIPPED_BUN_CA_POLICY_SH =
  '{ [ -z "${BUN_OPTIONS:-}" ] || export AGENT_LOFT_OS_CA_POLICY_SET=1; }'

/** setsid -f exits its parent, so the exec child records $$; BusyBox uses background setsid without -f. */
function setsidLaunchTail(
  spec: LoftdLaunchSpec,
  readiness: string,
  log: string,
  pidFile: string,
  launchEnv: readonly string[],
  hostEnv: readonly LoftdLaunchEnvEntry[]
): string[] {
  return [
    ...launchEnv,
    // Only WSL setsid launches receive this marker.
    ...withLegacyLoftdLaunchEnv([[ORCAD_WSL_HOST_ENV, '1']]).map(
      ([name, value]) => `${name}=${value}`
    ),
    ...withLegacyLoftdLaunchEnv(hostEnv).map(launchEnvAssignment),
    'sh -c \'loftd_detach() { if setsid -f true >/dev/null 2>&1; then setsid -f "$@"; ' +
      'else setsid "$@" & fi; }; loftd_detach "$@"\' loftd-detach',
    `sh -c '${writeLoftdPidAtomicallyCommand('$$', '$1')} && umask "$2" && shift 2 && ${PRESERVE_STRIPPED_BUN_CA_POLICY_SH} && unset BUN_BE_BUN BUN_OPTIONS && exec "$@"' loftd-launch ${pidFile}`,
    '"$loftd_login_umask"',
    '"$loftd_runtime" $loftd_runtime_flags $loftd_launch_v8_flags ${loftd_launch_entry:+"$loftd_launch_entry"}',
    `--json --bind ${quotePosixShell(spec.bindHost)} --port ${String(spec.port)}`,
    `> ${readiness} 2>> ${log} < /dev/null &&`,
    `loftd_wait=0; while [ ! -s ${pidFile} ] && [ "$loftd_wait" -lt ${ORCAD_SETSID_PID_WAIT_TRIES} ];`,
    'do sleep 0.05; loftd_wait=$((loftd_wait + 1)); done;',
    `cat ${pidFile}`
  ]
}

function launchEnvAssignment([name, value, mode]: LoftdLaunchEnvEntry): string {
  if (mode !== 'keep-existing') {
    return `${assertEnvName(name)}=${quotePosixShell(value)}`
  }
  // Inside "${NAME:-default}" quotes are literal, so only quote-free defaults are expressible.
  if (!/^[A-Za-z0-9._=:,/-]+$/.test(value)) {
    throw new Error(`loftd_launch_env_default_invalid:${name}`)
  }
  return `${assertEnvName(name)}="\${${name}:-${value}}"`
}

function assertEnvName(name: string): string {
  if (!/^[A-Z_][A-Z0-9_]*$/.test(name)) {
    throw new Error(`loftd_launch_env_name_invalid:${name}`)
  }
  return name
}

export function readLoftdReadinessCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  assertPosixHost(host)
  const readiness = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, LOFTD_READINESS_FILENAME)
  )
  return `head -c ${ORCAD_READINESS_MAX_BYTES + 1} ${readiness} 2>/dev/null || true`
}

/** LIVE/DEAD/UNKNOWN distinguish proven state from missing/denied identity probes.
 * No PID or readiness file means NEVER_LAUNCHED, which also proves this slot has no process. */
export function loftdLivenessProbeCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  if (isWindowsRemoteHost(host)) {
    return loftdWindowsSlotOpCommand(host, remoteInstallDir, 'liveness', [remoteInstallDir])
  }
  const pidFile = quotePosixShell(joinRemotePath(host, remoteInstallDir, ORCAD_PID_FILENAME))
  const readiness = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, LOFTD_READINESS_FILENAME)
  )
  const inSlot = (name: string): string =>
    quotePosixShell(joinRemotePath(host, remoteInstallDir, name))
  const launcher = inSlot(LOFTD_SLOT_ENTRY_NAMES.launcher)
  const server = inSlot(LOFTD_SLOT_ENTRY_NAMES.server)
  const legacyLauncher = inSlot(LEGACY_LOFTD_SLOT_ENTRY_NAMES.launcher)
  const legacyServer = inSlot(LEGACY_LOFTD_SLOT_ENTRY_NAMES.server)
  const standalone = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, ORCAD_STANDALONE_POSIX_EXECUTABLE)
  )
  return [
    posixProcessAliveShellFunction({ refuseUnverifiable: true }),
    posixProcessArgsShellFunction(),
    // PID reuse needs argv identity; absent ps leaves conservative liveness checks to decide.
    `loftd_launcher=${launcher}; loftd_server=${server}; loftd_standalone=${standalone};`,
    `loftd_legacy_launcher=${legacyLauncher}; loftd_legacy_server=${legacyServer};`,
    // The probe's own shell, or the shell wrapping it, carries the slot paths in its argv; after a
    // restart either can hold the old PID. A shell elsewhere may be an older launcher's live parent.
    // Match standalone server flag `--json` so BUN_BE_BUN child workers (detached daemon/CLI) never mimic server liveness.
    'loftd_reused() { { [ "$1" = "$$" ] || [ "$1" = "$PPID" ]; } && return 0; ' +
      'args=$(loftd_args "$1") && [ -n "$args" ] && ' +
      'case "$args" in *"$loftd_launcher"* | *"$loftd_server"* | *"$loftd_legacy_launcher"* | *"$loftd_legacy_server"* | *"$loftd_standalone --json"*) return 1;; *) return 0;; esac; };',
    posixSlotProcessScanShellFunction(),
    `pid=$(cat ${pidFile} 2>/dev/null);`,
    'case "$pid" in',
    `"" ) if [ -e ${pidFile} ] || [ -e ${readiness} ]; then loftd_unnamed; else echo ${ORCAD_NEVER_LAUNCHED}; fi;;`,
    '*[!0-9]* ) loftd_unnamed;;',
    '* ) if loftd_reused "$pid"; then echo DEAD; elif loftd_alive "$pid"; then echo LIVE; else echo DEAD; fi;;',
    'esac'
  ].join(' ')
}

export const ORCAD_NEVER_LAUNCHED = 'NEVER_LAUNCHED'

export type LoftdLiveness = 'LIVE' | 'DEAD' | 'UNKNOWN' | typeof ORCAD_NEVER_LAUNCHED

export function parseLoftdLiveness(output: string): LoftdLiveness {
  const value = output.trim().split('\n').pop()?.trim()
  return value === 'LIVE' || value === 'DEAD' || value === ORCAD_NEVER_LAUNCHED ? value : 'UNKNOWN'
}

/** Only DEAD/NEVER_LAUNCHED permit lifecycle changes; UNKNOWN proves nothing. */
export function loftdLivenessProvenExited(liveness: LoftdLiveness): boolean {
  return liveness === 'DEAD' || liveness === ORCAD_NEVER_LAUNCHED
}

export function loftdLivenessAnswerBlocksGc(output: string): boolean {
  return loftdLivenessBlocksGc(parseLoftdLiveness(output))
}

export function loftdLivenessBlocksGc(liveness: LoftdLiveness): boolean {
  return !loftdLivenessProvenExited(liveness)
}

export type LoftdReadinessParse =
  | { state: 'ready'; readiness: ServeReadiness }
  | { state: 'pending' }
  | { state: 'malformed'; reason: string }

/** Treat an unfinished last line as pending; polling can race a candidate stdout append. */
export function parseLoftdReadinessOutput(raw: string): LoftdReadinessParse {
  if (Buffer.byteLength(raw, 'utf8') > ORCAD_READINESS_MAX_BYTES) {
    return { state: 'malformed', reason: 'readiness payload exceeds the 256 KiB limit' }
  }
  const lines = raw.split('\n')
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) {
      continue
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      // Only an unterminated last line can recover from a partial write.
      return index === lines.length - 1
        ? { state: 'pending' }
        : { state: 'malformed', reason: 'readiness line is not valid JSON' }
    }
    if (typeof parsed !== 'object' || parsed === null) {
      continue
    }
    const payload = parsed as { type?: unknown }
    if (!isServerReadyType(payload.type)) {
      return {
        state: 'malformed',
        reason: `expected a server readiness line, got type=${JSON.stringify(payload.type)}`
      }
    }
    return { state: 'ready', readiness: toServeReadiness(payload as Record<string, unknown>) }
  }
  return { state: 'pending' }
}

function toServeReadiness(payload: Record<string, unknown>): ServeReadiness {
  return {
    runtimeId: typeof payload.runtimeId === 'string' ? payload.runtimeId : '',
    boundEndpoint: typeof payload.boundEndpoint === 'string' ? payload.boundEndpoint : null,
    advertisedEndpoint:
      typeof payload.advertisedEndpoint === 'string' ? payload.advertisedEndpoint : null,
    managedWslCliReconciliation:
      payload.managedWslCliReconciliation === 'pending' ||
      payload.managedWslCliReconciliation === 'failed'
        ? payload.managedWslCliReconciliation
        : 'settled',
    pairing: payload.pairing as ServeReadiness['pairing'],
    ...(payload.health ? { health: payload.health as ServeReadiness['health'] } : {})
  }
}
