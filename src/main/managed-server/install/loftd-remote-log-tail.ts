// Decorate logged errors with a bounded redacted host tail, never telemetry; missing host evidence preserves the original failure.
import { redactString } from '../../../shared/observability/redactor'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { ORCAD_LOG_FILENAME } from './loftd-remote-host-support'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import {
  loftdWindowsSlotOpCommand,
  readLoftdWindowsEncodedAnswer
} from './loftd-remote-windows-node'
import { LOFTD_WINDOWS_LOG_TAIL_MARKER } from '../host-state/loftd-windows-host-script'
import type { LoftdRemoteExecTarget } from './loftd-remote-runtime-control'

export const LOFTD_LOG_TAIL_LINES = 40
export const ORCAD_LOG_TAIL_MAX_BYTES = 8 * 1024
// Error decoration must not add an unbounded delay.
const LOFTD_LOG_TAIL_TIMEOUT_MS = 10_000

export function loftdLogTailCommand(host: RemoteHostPlatform, slotDir: string): string {
  const log = joinRemotePath(host, slotDir, ORCAD_LOG_FILENAME)
  if (isWindowsRemoteHost(host)) {
    return loftdWindowsSlotOpCommand(host, slotDir, 'log-tail', [
      log,
      String(ORCAD_LOG_TAIL_MAX_BYTES)
    ])
  }
  return `tail -c ${ORCAD_LOG_TAIL_MAX_BYTES} ${quotePosixShell(log)} 2>/dev/null || true`
}

export function parseLoftdLogTail(host: RemoteHostPlatform, output: string): string | null {
  const raw = isWindowsRemoteHost(host)
    ? (readLoftdWindowsEncodedAnswer(output, LOFTD_WINDOWS_LOG_TAIL_MARKER) ?? '')
    : output
  const bounded = Buffer.from(raw, 'utf8').subarray(-ORCAD_LOG_TAIL_MAX_BYTES).toString('utf8')
  const lines = bounded.replace(/\s+$/u, '').split(/\r?\n/u).slice(-LOFTD_LOG_TAIL_LINES)
  const tail = redactString(lines.join('\n'))
  return tail.trim() ? tail : null
}

async function readLoftdLogTail(
  target: LoftdRemoteExecTarget,
  slotDir: string
): Promise<string | null> {
  try {
    // Observe cancellation failures without reusing the already-aborted request signal.
    const output = await execCommand(target.conn, loftdLogTailCommand(target.host, slotDir), {
      wrapCommand: target.host.commandDialect !== 'powershell',
      timeoutMs: LOFTD_LOG_TAIL_TIMEOUT_MS
    })
    return parseLoftdLogTail(target.host, output)
  } catch (error) {
    console.warn('[ssh] Could not read the orcad.log tail:', error)
    return null
  }
}

export async function withLoftdLogTail(
  target: LoftdRemoteExecTarget,
  slotDir: string,
  message: string
): Promise<string> {
  const tail = await readLoftdLogTail(target, slotDir)
  return tail ? `${message}\nLast lines of orcad.log:\n${tail}` : message
}
