import { LOFTD_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/loftd-distribution/loftd-profile-preflight'
import type { LoftdHostLayout } from './loftd-host-layout'
import {
  loftdLaunchCommand,
  parseLoftdReadinessOutput,
  type LoftdLaunchSpec,
  type LoftdReadinessParse
} from './loftd-remote-launch'
import {
  hasWindowsLoftdLaunchReport,
  readWindowsLoftdLaunchReport,
  readWindowsLoftdSlotRuntime,
  readWindowsLoftdSlotEntry,
  windowsLoftdLaunchCommand,
  windowsLoftdLaunchRuntimeCommand
} from './loftd-remote-launch-windows'
import {
  LOFTD_READINESS_WAIT_MAX_SECONDS,
  loftdLaunchExitedDuringWait,
  loftdReadinessWaitCommand,
  parseLoftdReadinessWaitOutput
} from './loftd-remote-readiness-wait'
import type { LoftdHostTransport } from './loftd-host-transport'
import { errorMessage } from '../../../shared/errors/error-message'
import {
  execCommand,
  isSshCommandExitError,
  isUnconfirmedSshCommandTermination
} from '../../ssh/remote-exec/remote-exec-command'
import {
  currentLoftdFence,
  isLoftdFenceLost,
  LoftdFenceLostError,
  posixLoftdFenceGuard
} from '../activation/loftd-activation-fence-scope'
import { loftdWindowsHomeOpCommand } from './loftd-remote-windows-node'
import { LOFTD_WINDOWS_FENCE_ARG } from '../host-state/loftd-windows-host-fence-ops'
import {
  isWindowsRemoteHost,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

// Pause even after early host answers to avoid a tight retry loop.
const READINESS_RETRY_PAUSE_MS = 1_000

export type LoftdRemoteExecTarget = {
  conn: LoftdHostTransport
  host: RemoteHostPlatform
  signal?: AbortSignal
  /** Locates the runtime store for host-record scripts; required on Windows, unused elsewhere. */
  remoteHome?: string
  /** Only the one-time move off a 1.7.x install reads `legacy` names; everything else is `loft`. */
  hostLayout?: LoftdHostLayout
}

/** A held activation fence must still name this run before any host step. */
export async function execLoftdRemote(
  target: LoftdRemoteExecTarget,
  command: string,
  signal = target.signal,
  beforeDispatch?: () => void
): Promise<string> {
  const fence = currentLoftdFence()
  const run = (line: string): Promise<string> =>
    execCommand(target.conn, line, {
      wrapCommand: target.host.commandDialect !== 'powershell',
      signal
    })
  try {
    if (!fence) {
      beforeDispatch?.()
      return await run(command)
    }
    if (!isWindowsRemoteHost(target.host)) {
      beforeDispatch?.()
      return await run(`${posixLoftdFenceGuard(fence)} ${command}`)
    }
    // Host ops check ownership internally; other commands need a preceding check.
    if (!command.includes(LOFTD_WINDOWS_FENCE_ARG) && target.remoteHome) {
      await run(loftdWindowsHomeOpCommand(target.host, target.remoteHome, 'fence-check', []))
    }
    beforeDispatch?.()
    return await run(command)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    throw isLoftdFenceLost(error) ? new LoftdFenceLostError() : error
  }
}

/** Only confirmed failures use fallback; unconfirmed failures and lost fences propagate. */
export function execLoftdRemoteOr(
  target: LoftdRemoteExecTarget,
  command: string,
  fallback = ''
): Promise<string> {
  return execLoftdRemote(target, command).catch((error: unknown) => {
    if (isUnconfirmedSshCommandTermination(error) || error instanceof LoftdFenceLostError) {
      throw error
    }
    return fallback
  })
}

/** Recovery paths must finish even when the request that started them was cancelled. */
export function withoutAbortSignal<T extends { signal?: AbortSignal }>(
  options: T
): Omit<T, 'signal'> {
  const { signal: _signal, ...rest } = options
  return rest
}

export async function launchLoftdAndAwaitReadiness(
  target: LoftdRemoteExecTarget & {
    readinessTimeoutMs?: number
    sleep?: (ms: number) => Promise<void>
  },
  spec: LoftdLaunchSpec
): Promise<LoftdReadinessParse> {
  if (isWindowsRemoteHost(target.host)) {
    const slotAnswer = await execLoftdRemote(
      target,
      windowsLoftdLaunchRuntimeCommand(target.host, spec.remoteInstallDir)
    )
    const slotRuntime = readWindowsLoftdSlotRuntime(slotAnswer)
    const slotEntry = readWindowsLoftdSlotEntry(slotAnswer, target.host, spec.remoteInstallDir)
    readWindowsLoftdLaunchReport(
      await windowsLaunchReportOutput(
        target,
        windowsLoftdLaunchCommand(target.host, spec, slotRuntime, slotEntry)
      )
    )
  } else {
    await execLoftdRemote(
      target,
      loftdLaunchCommand(
        target.host,
        spec,
        target.conn.loftdLaunchDetach ?? 'nohup',
        (await target.conn.loftdLaunchEnv?.({ fullVersion: spec.fullVersion })) ?? []
      )
    )
  }
  const deadline = Date.now() + (target.readinessTimeoutMs ?? LOFTD_STARTUP_READINESS_TIMEOUT_MS)
  const sleep = target.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  let last = parseLoftdReadinessOutput('')
  let lastWaitError: unknown
  // Always read once, even if client scheduling outlasted the deadline.
  for (let first = true; first || Date.now() < deadline; first = false) {
    target.signal?.throwIfAborted()
    const waitSeconds = Math.min(
      LOFTD_READINESS_WAIT_MAX_SECONDS,
      Math.ceil((deadline - Date.now()) / 1000)
    )
    let output: string
    try {
      output = await execLoftdRemote(
        target,
        loftdReadinessWaitCommand(target.host, spec.remoteInstallDir, waitSeconds)
      )
    } catch (error) {
      if (
        (error instanceof Error && error.name === 'AbortError') ||
        isUnconfirmedSshCommandTermination(error) ||
        error instanceof LoftdFenceLostError
      ) {
        throw error
      }
      // Failed reads do not prove launch failure; stopping here could kill a healthy candidate.
      lastWaitError = error
      console.warn(`[orcad] readiness wait failed; retrying: ${errorMessage(error)}`)
      await sleep(READINESS_RETRY_PAUSE_MS)
      continue
    }
    target.signal?.throwIfAborted()
    lastWaitError = undefined
    last = parseLoftdReadinessWaitOutput(target.host, output)
    // An exited launch answers as the deadline would, so callers attach the same log tail.
    if (last.state !== 'pending' || loftdLaunchExitedDuringWait(target.host, output)) {
      return last
    }
    await sleep(READINESS_RETRY_PAUSE_MS)
  }
  if (lastWaitError !== undefined) {
    throw lastWaitError
  }
  return last
}

/** The launcher writes its report before exiting nonzero, so a failed launch still names its cause. */
async function windowsLaunchReportOutput(
  target: LoftdRemoteExecTarget,
  command: string
): Promise<string> {
  try {
    return await execLoftdRemote(target, command)
  } catch (error) {
    // Without a report the command error carries the better diagnostic.
    if (isSshCommandExitError(error) && hasWindowsLoftdLaunchReport(error.stdout)) {
      return error.stdout
    }
    throw error
  }
}
