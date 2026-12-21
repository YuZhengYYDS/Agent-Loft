// Consume clean idle-stop evidence once; discard failed stops so later crashes cannot inherit it.
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  LOFTD_IDLE_STOP_RECORD_FILENAME,
  LoftdIdleStopRecordSchema,
  type LoftdIdleStopRecord
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-idle-exit'
import type { LoftdIdleExitEvidence } from './loftd-idle-exit-monitor'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'
import { LEGACY_LOFTD_IDLE_STOP_KIND } from '../../../../shared/legacy/orca-persisted-names'

const RECORD_MAX_BYTES = 16 * 1024

export function loftdIdleStopRecordPath(userDataPath: string): string {
  return join(userDataPath, LOFTD_IDLE_STOP_RECORD_FILENAME)
}

export function writeLoftdIdleStopRecord(
  userDataPath: string,
  evidence: LoftdIdleExitEvidence,
  version: string
): void {
  const record: LoftdIdleStopRecord = {
    schemaVersion: 1,
    kind: LEGACY_LOFTD_IDLE_STOP_KIND,
    pid: process.pid,
    version,
    quietSince: new Date(evidence.quietSince).toISOString(),
    stoppedAt: new Date(evidence.stoppedAt).toISOString(),
    idleTimeoutMs: evidence.timeoutMs
  }
  if (!writeDurableSecureJsonFile(loftdIdleStopRecordPath(userDataPath), record)) {
    throw new Error('loftd_idle_stop_record_permissions_unconfirmed')
  }
}

export function consumeLoftdIdleStopRecord(userDataPath: string): LoftdIdleStopRecord | null {
  const path = loftdIdleStopRecordPath(userDataPath)
  let record: LoftdIdleStopRecord | null = null
  try {
    const raw = readNodeFileSyncWithinLimit(path, RECORD_MAX_BYTES).buffer.toString('utf8')
    record = LoftdIdleStopRecordSchema.parse(JSON.parse(raw))
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return null
    }
    console.error('[orcad] ignoring an unreadable idle-stop record:', error)
  }
  rmSync(path, { force: true })
  return record
}

export function discardLoftdIdleStopRecord(userDataPath: string): void {
  rmSync(loftdIdleStopRecordPath(userDataPath), { force: true })
}
