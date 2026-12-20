import { createHash } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import {
  LOFTD_MANAGED_STOP_REQUEST_MAX_BYTES,
  ORCAD_MANAGED_STOP_REQUEST_PREFIX,
  LoftdManagedStopRequestSchema,
  type LoftdManagedStopContext,
  type LoftdManagedStopInstance,
  type LoftdManagedStopRequest
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'
import {
  readLoftdInstanceLockRecord,
  type LoftdLockRecord
} from '../../instance-lock/loftd-instance-lock-record'

/** Nonce-scoped paths prevent requests from addressing a previous instance. */
export function loftdManagedStopRequestPath(instance: LoftdManagedStopInstance): string {
  const digest = createHash('sha256').update(instance.nonce).digest('hex')
  return join(dirname(instance.lockPath), `${ORCAD_MANAGED_STOP_REQUEST_PREFIX}.${digest}`)
}

export function readLoftdManagedStopRequest(path: string): LoftdManagedStopRequest {
  if (!lstatSync(path).isFile()) {
    throw new Error('orcad_managed_stop_request_not_regular_file')
  }
  const { buffer } = readNodeFileSyncWithinLimit(path, LOFTD_MANAGED_STOP_REQUEST_MAX_BYTES)
  return LoftdManagedStopRequestSchema.parse(JSON.parse(buffer.toString('utf8')))
}

function sameLoftdManagedStopInstance(
  left: LoftdManagedStopInstance,
  right: Pick<LoftdManagedStopInstance, 'pid' | 'startedAtMs' | 'nonce'>
): boolean {
  return (
    left.pid === right.pid && left.startedAtMs === right.startedAtMs && left.nonce === right.nonce
  )
}

export function loftdInstanceLockNames(instance: LoftdManagedStopInstance): boolean {
  return readLoftdInstanceLockNaming(instance) !== null
}

export function readLoftdInstanceLockNaming(
  instance: LoftdManagedStopInstance
): LoftdLockRecord | null {
  if (!lstatSync(instance.lockPath).isFile()) {
    return null
  }
  const record = readLoftdInstanceLockRecord(instance.lockPath)
  return record !== null && sameLoftdManagedStopInstance(instance, record) ? record : null
}

export function validateLoftdManagedStopRequest(
  context: LoftdManagedStopContext,
  requestPath: string
): LoftdManagedStopRequest {
  const request = readLoftdManagedStopRequest(requestPath)
  if (
    request.version !== context.version ||
    request.runtimeId !== context.runtimeId ||
    // Windows clients and servers may use different separators for the same lock.
    resolve(request.instance.lockPath) !== resolve(context.instance.lockPath) ||
    !sameLoftdManagedStopInstance(request.instance, context.instance)
  ) {
    throw new Error('orcad_managed_stop_request_identity_mismatch')
  }
  if (!loftdInstanceLockNames(context.instance)) {
    throw new Error('orcad_managed_stop_instance_lock_changed')
  }
  return request
}
