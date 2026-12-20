// Request shutdown without signaling; only kernel identity, owner change or PID absence proves exit.
import { setTimeout as delay } from 'node:timers/promises'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  LoftdManagedStopRequestSchema,
  loftdManagedStopRequestKey,
  type LoftdManagedStopInstance,
  type LoftdManagedStopRequest,
  type LoftdManagedStopVerdict
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'
import {
  compareLoftdProcessIdentity,
  recordedLoftdProcessIncarnation,
  type LoftdProcessIdentityReaders,
  type LoftdRecordedIdentity
} from '../../instance-lock/loftd-process-start-time'
import { getPsProcessIdentityAsync } from '../../../daemon/endpoint/identity/daemon-process-identity-query'
import {
  hasErrorCode,
  inspectProcessSignal
} from '../../../daemon/endpoint/identity/daemon-process-inspection'
import { persistLoftdCompletedStopReceipt } from './loftd-completed-stop-receipt'
import { readLoftdManagedStopDecision } from './loftd-managed-stop-decision'
import { withdrawLoftdManagedStopRequest } from './loftd-managed-stop-cancellation'
import {
  loftdInstanceLockNames,
  loftdManagedStopRequestPath,
  readLoftdInstanceLockNaming,
  readLoftdManagedStopRequest
} from './loftd-managed-stop-request'
import {
  LOFTD_STOP_COMPLETION_POLL_ATTEMPTS,
  LOFTD_STOP_COMPLETION_POLL_MS
} from './loftd-stop-deadlines'

type LoftdProcessProbe = (pid: number) => 'alive' | 'missing' | 'unverifiable'

export type LoftdManagedStopCompletionOptions = LoftdProcessIdentityReaders & {
  probeProcess?: LoftdProcessProbe
  sleep?: () => Promise<void>
  attempts?: number
  now?: () => Date
}

function defaultProbe(pid: number): ReturnType<LoftdProcessProbe> {
  const signal = inspectProcessSignal(pid)
  // EPERM proves some process holds the PID; it cannot prove ours exited.
  return signal === 'occupied' ? 'alive' : signal === 'missing' ? 'missing' : 'unverifiable'
}

async function observeInstance(
  instance: LoftdManagedStopInstance,
  recorded: LoftdRecordedIdentity,
  options: LoftdManagedStopCompletionOptions
): Promise<LoftdManagedStopVerdict> {
  const probe = (options.probeProcess ?? defaultProbe)(instance.pid)
  if (probe !== 'alive') {
    return probe === 'missing' ? 'exited' : 'unverifiable'
  }
  // macOS reads start time by forking setuid ps: run it async so polls never block this loop.
  // Linux procfs, Windows kernel reads and recorded incarnations stay with the sync readers.
  const startedAtMs =
    process.platform !== 'darwin' ||
    options.startedAtMs ||
    recordedLoftdProcessIncarnation(recorded)
      ? undefined
      : ((await getPsProcessIdentityAsync(instance.pid))?.startedAtMs ?? null)
  // Wall-clock drift alone cannot prove PID reuse.
  const identity = compareLoftdProcessIdentity(
    instance.pid,
    recorded,
    startedAtMs === undefined ? options : { ...options, startedAtMs: () => startedAtMs }
  )
  return identity === 'differs' ? 'exited' : identity === 'unproven' ? 'unverifiable' : 'live'
}

/** Recover incarnation data from the lock for older clients that omit it. */
function recordedIdentity(instance: LoftdManagedStopInstance): LoftdRecordedIdentity {
  if (recordedLoftdProcessIncarnation(instance)) {
    return instance
  }
  let record: LoftdRecordedIdentity | null = null
  try {
    record = readLoftdInstanceLockNaming(instance)
  } catch {
    return instance
  }
  if (!record) {
    return instance
  }
  return { ...instance, ...recordedLoftdProcessIncarnation(record), identity: record.identity }
}

export async function completeLoftdManagedStop(
  input: LoftdManagedStopRequest,
  options: LoftdManagedStopCompletionOptions = {}
): Promise<LoftdManagedStopVerdict> {
  const request = LoftdManagedStopRequestSchema.parse(input)
  const attempts = options.attempts ?? LOFTD_STOP_COMPLETION_POLL_ATTEMPTS
  if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 240) {
    throw new Error('orcad_managed_stop_invalid_attempts')
  }
  const completed = (): 'exited' => {
    persistLoftdCompletedStopReceipt(request, (options.now ?? (() => new Date()))())
    return 'exited'
  }
  const recorded = recordedIdentity(request.instance)
  let verdict = await observeInstance(request.instance, recorded, options)
  if (verdict !== 'live') {
    return verdict === 'exited' ? completed() : verdict
  }
  if (!lockStillNamesInstance(request.instance)) {
    // A live process that relinquished its lock is no longer ours to address.
    return 'unverifiable'
  }
  if (readLoftdManagedStopDecision(request) === 'canceled') {
    return 'live'
  }
  const requestPath = loftdManagedStopRequestPath(request.instance)
  if (!existingRequestMatches(requestPath, request)) {
    return 'unverifiable'
  }
  if (!writeDurableSecureJsonFile(requestPath, request)) {
    throw new Error('orcad_managed_stop_request_permissions_unconfirmed')
  }
  // A cancel between the first check and write had no request file to remove.
  if (readLoftdManagedStopDecision(request) === 'canceled') {
    withdrawLoftdManagedStopRequest(request)
    return 'live'
  }
  for (let attempt = 0; attempt < attempts; attempt++) {
    await (options.sleep ?? (() => delay(LOFTD_STOP_COMPLETION_POLL_MS)))()
    verdict = await observeInstance(request.instance, recorded, options)
    if (verdict !== 'live') {
      return verdict === 'exited' ? completed() : verdict
    }
  }
  return 'live'
}

function lockStillNamesInstance(instance: LoftdManagedStopInstance): boolean {
  try {
    return loftdInstanceLockNames(instance)
  } catch {
    return false
  }
}

function existingRequestMatches(path: string, request: LoftdManagedStopRequest): boolean {
  try {
    return (
      loftdManagedStopRequestKey(readLoftdManagedStopRequest(path)) ===
      loftdManagedStopRequestKey(request)
    )
  } catch (error) {
    return hasErrorCode(error, 'ENOENT')
  }
}
