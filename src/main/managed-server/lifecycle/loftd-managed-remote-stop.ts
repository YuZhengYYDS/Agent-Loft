// Readiness and instance-lock records must agree before the slot's own build requests a stop.
import { randomUUID } from 'node:crypto'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  selectLoftdSlotEntryCommand,
  selectLoftdSlotRuntimeCommand
} from '../install/loftd-remote-runtime'
import { readWindowsLoftdSlotEntry } from '../install/loftd-remote-launch-windows'
import {
  parseLoftdReadinessWaitOutput,
  readLoftdReadinessNowCommand
} from '../install/loftd-remote-readiness-wait'
import { execLoftdRemote } from '../install/loftd-remote-runtime-control'
import { readLoftdRemoteInstanceLock } from '../install/loftd-remote-record-file'
import { loftdSlotDir, type LoftdSlotOptions } from '../activation/loftd-recovery-slot'
import { isWindowsRemoteHost, joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import {
  loftdWindowsNodeCommandLine,
  loftdWindowsSlotOpCommand,
  readLoftdWindowsEncodedAnswer
} from '../install/loftd-remote-windows-node'
import { LOFTD_WINDOWS_RUNTIME_MARKER } from '../host-state/loftd-windows-host-script'
import { parseLoftdInstanceLockRecord } from '../../loftd/instance-lock/loftd-instance-lock-record'
import {
  LOFTD_CANCEL_MANAGED_STOP_FLAG,
  LOFTD_COMPLETE_MANAGED_STOP_FLAG,
  LOFTD_MANAGED_STOP_REQUEST_FILE_FLAG,
  ORCAD_STOP_REQUESTS_CAPABILITY,
  LoftdManagedStopCancellationSchema,
  LoftdManagedStopCompletionSchema,
  type LoftdManagedStopCancellation,
  type LoftdManagedStopCompletion,
  type LoftdManagedStopContext,
  type LoftdManagedStopRequest
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'

const LOCK_RECORD_MAX_BYTES = 64 * 1024

export class LoftdManagedStopDispatchExpiredError extends Error {
  constructor() {
    super('The admission fence went stale before the stop could be sent. Loftd keeps serving.')
  }
}

export function createLoftdManagedStopRequest(
  context: LoftdManagedStopContext,
  transactionId: string,
  admissionDeadline?: number
): LoftdManagedStopRequest {
  const request = { ...context, transactionId, retireIdleDaemon: true as const }
  return admissionDeadline === undefined
    ? { ...request, schemaVersion: 1 }
    : { ...request, schemaVersion: 2, admissionDeadline }
}

export type LoftdManagedStopTarget =
  | { state: 'ready'; context: LoftdManagedStopContext; fencedManagedStop: boolean }
  | { state: 'refused'; verdict: 'unverifiable'; code: string; reason: string }

function refused(code: string, reason: string): LoftdManagedStopTarget {
  return { state: 'refused', verdict: 'unverifiable', code, reason }
}

export async function readRemoteLoftdManagedStopTarget(
  options: LoftdSlotOptions,
  version: string
): Promise<LoftdManagedStopTarget> {
  const slotDir = loftdSlotDir(options, version)
  const readiness = parseLoftdReadinessWaitOutput(
    options.host,
    await execLoftdRemote(options, readLoftdReadinessNowCommand(options.host, slotDir))
  )
  if (readiness.state !== 'ready' || !readiness.readiness.health) {
    return refused(
      'loftd_managed_stop_readiness_unverifiable',
      `orcad ${version} has no readable readiness record, so the running instance is unknown.`
    )
  }
  const { health, runtimeId } = readiness.readiness
  if (health.stopRequests !== ORCAD_STOP_REQUESTS_CAPABILITY) {
    return refused(
      'loftd_managed_stop_unsupported',
      `orcad ${version} predates managed stop requests; it can only be stopped by signal.`
    )
  }
  const { read: lockRead, lockPath } = await readLoftdRemoteInstanceLock(
    options,
    options.userDataDir,
    LOCK_RECORD_MAX_BYTES
  )
  const lock = lockRead.state === 'present' ? parseLoftdInstanceLockRecord(lockRead.raw) : null
  if (!lock || lock.pid !== health.pid || !runtimeId) {
    return refused(
      'loftd_managed_stop_instance_unverifiable',
      `The instance lock does not name the orcad ${version} that published readiness.`
    )
  }
  return {
    state: 'ready',
    fencedManagedStop: health.fencedManagedStop === true,
    context: {
      version,
      runtimeId,
      instance: {
        pid: lock.pid,
        startedAtMs: lock.startedAtMs,
        // Newer slots use boot/start ticks to avoid wall-clock drift; older readers drop them.
        ...(lock.linuxStartTicks && lock.bootId
          ? { linuxStartTicks: lock.linuxStartTicks, bootId: lock.bootId }
          : {}),
        nonce: lock.nonce,
        lockPath
      }
    }
  }
}

export async function completeRemoteLoftdManagedStop(
  options: LoftdSlotOptions,
  request: LoftdManagedStopRequest,
  stillFenced?: () => boolean
): Promise<LoftdManagedStopCompletion> {
  const beforeDispatch =
    stillFenced &&
    (() => {
      if (!stillFenced()) {
        throw new LoftdManagedStopDispatchExpiredError()
      }
    })
  return LoftdManagedStopCompletionSchema.parse(
    await runSlotCommand(options, request, LOFTD_COMPLETE_MANAGED_STOP_FLAG, beforeDispatch)
  )
}

export async function cancelRemoteLoftdManagedStop(
  options: LoftdSlotOptions,
  request: LoftdManagedStopRequest
): Promise<LoftdManagedStopCancellation> {
  return LoftdManagedStopCancellationSchema.parse(
    await runSlotCommand(options, request, LOFTD_CANCEL_MANAGED_STOP_FLAG)
  )
}

// The slot's own build owns its stop-request format.
async function runSlotCommand(
  options: LoftdSlotOptions,
  request: LoftdManagedStopRequest,
  flag: string,
  beforeDispatch?: () => void
): Promise<unknown> {
  const slotDir = loftdSlotDir(options, request.version)
  const output = isWindowsRemoteHost(options.host)
    ? await runWindowsSlotCommand(options, slotDir, request, flag, beforeDispatch)
    : await execLoftdRemote(
        options,
        `${selectLoftdSlotRuntimeCommand(options.host, slotDir, options.nodePath)} && ` +
          `${selectLoftdSlotEntryCommand(options.host, slotDir)}; ` +
          `unset BUN_BE_BUN BUN_OPTIONS; ` +
          `"$loftd_runtime" \${loftd_entry:+"$loftd_entry"} ${flag} ${quotePosixShell(JSON.stringify(request))}`,
        options.signal,
        beforeDispatch
      )
  const line = output
    .trim()
    .split('\n')
    .findLast((candidate) => candidate.trim().startsWith('{'))
  if (!line) {
    throw new Error('orcad managed stop command returned no verifiable answer')
  }
  const parsed: unknown = JSON.parse(line)
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('orcad managed stop command returned no verifiable answer')
  }
  if (!('transactionId' in parsed) || parsed.transactionId !== request.transactionId) {
    throw new Error('orcad managed stop command answered another transaction')
  }
  if (
    request.schemaVersion === 2 &&
    (!('schemaVersion' in parsed) ||
      parsed.schemaVersion !== 2 ||
      !('admissionDeadline' in parsed) ||
      parsed.admissionDeadline !== request.admissionDeadline)
  ) {
    throw new Error('orcad managed stop command did not confirm the admission deadline')
  }
  if (
    request.schemaVersion === 2 &&
    flag === LOFTD_CANCEL_MANAGED_STOP_FLAG &&
    (!('outcome' in parsed) || (parsed.outcome !== 'canceled' && parsed.outcome !== 'dispatched'))
  ) {
    throw new Error('orcad managed stop command did not confirm the stop decision')
  }
  return parsed
}

// Stage JSON on Windows to avoid two command-line quoting layers.
async function runWindowsSlotCommand(
  options: LoftdSlotOptions,
  slotDir: string,
  request: LoftdManagedStopRequest,
  flag: string,
  beforeDispatch?: () => void
): Promise<string> {
  const slotAnswer = await execLoftdRemote(
    options,
    loftdWindowsSlotOpCommand(options.host, slotDir, 'slot-runtime', [slotDir])
  )
  const runtime = readLoftdWindowsEncodedAnswer(slotAnswer, LOFTD_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this orcad slot needs.')
  }
  const entry = readWindowsLoftdSlotEntry(slotAnswer, options.host, slotDir)
  const staged = joinRemotePath(options.host, slotDir, `.orcad-stop-command-${randomUUID()}.json`)
  let removeStaged = true
  try {
    await options.conn.writeFile(staged, JSON.stringify(request), {
      hostPlatform: options.host,
      signal: options.signal
    })
    return await execLoftdRemote(
      options,
      loftdWindowsNodeCommandLine(runtime, [
        ...(entry ? [entry] : []),
        flag,
        LOFTD_MANAGED_STOP_REQUEST_FILE_FLAG,
        staged
      ]),
      options.signal,
      beforeDispatch
    )
  } catch (error) {
    // Unconfirmed commands may still be reading the staged request.
    removeStaged = !isUnconfirmedSshCommandTermination(error)
    throw error
  } finally {
    if (removeStaged) {
      await execLoftdRemote(
        options,
        loftdWindowsSlotOpCommand(options.host, slotDir, 'remove-file', [staged])
      ).catch(() => {})
    }
  }
}
