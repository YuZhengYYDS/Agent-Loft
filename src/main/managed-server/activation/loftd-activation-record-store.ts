// Unreadable activation records must fail closed; treating them as absent could overwrite a live install and its rollback target.
import type { LoftdHostTransport } from '../install/loftd-host-transport'
import { loftdHostLayoutNames, type LoftdHostLayout } from '../install/loftd-host-layout'
import {
  emptyLoftdActivationRecord,
  parseLoftdActivationRecord,
  parseLoftdActivationRecordStrict,
  serializeLoftdActivationRecord,
  type LoftdActivationReadResult,
  type LoftdActivationRecord
} from './loftd-activation-record'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  readBoundedLoftdRemoteRecord,
  writeAtomicLoftdRemoteRecord
} from '../install/loftd-remote-record-file'

const LOFTD_ACTIVATION_RECORD_MAX_BYTES = 64 * 1024

type ActivationRecordTarget = {
  conn: LoftdHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  signal?: AbortSignal
  hostLayout?: LoftdHostLayout
}

export function loftdActivationPath(
  host: RemoteHostPlatform,
  remoteHome: string,
  layout?: LoftdHostLayout
): string {
  const names = loftdHostLayoutNames(layout)
  return joinRemotePath(host, remoteHome, names.remoteDir, names.activationRecord)
}

async function readActivationRecordState(
  options: ActivationRecordTarget
): Promise<LoftdActivationReadResult> {
  const read = await readBoundedLoftdRemoteRecord(
    options,
    loftdActivationPath(options.host, options.remoteHome, options.hostLayout),
    LOFTD_ACTIVATION_RECORD_MAX_BYTES
  )
  return read.state === 'absent' ? read : parseLoftdActivationRecord(read.raw)
}

export async function readLoftdActivationRecord(
  options: ActivationRecordTarget
): Promise<LoftdActivationRecord> {
  const parsed = await readActivationRecordState(options)
  if (parsed.state === 'ok') {
    return parsed.record
  }
  if (parsed.state === 'unreadable') {
    throw new Error(`Cannot read this host's orcad activation record: ${parsed.reason}`)
  }
  return emptyLoftdActivationRecord()
}

/** For a supervisor boot: only a missing file or an explicit null means nothing is active. */
export async function readLoftdActivationRecordStrict(
  options: ActivationRecordTarget
): Promise<LoftdActivationRecord> {
  const path = loftdActivationPath(options.host, options.remoteHome, options.hostLayout)
  const read = await readBoundedLoftdRemoteRecord(options, path, LOFTD_ACTIVATION_RECORD_MAX_BYTES)
  if (read.state === 'absent') {
    return emptyLoftdActivationRecord()
  }
  const parsed = parseLoftdActivationRecordStrict(read.raw)
  if (parsed.state !== 'ok') {
    throw new Error(
      `The activation record at ${path} is malformed (${parsed.state === 'absent' ? 'empty' : parsed.reason}).`
    )
  }
  return parsed.record
}

/** Refuse replacement of unreadable records, including schemas written by newer clients. */
export async function writeLoftdActivationRecord(
  options: ActivationRecordTarget,
  record: LoftdActivationRecord
): Promise<void> {
  const existing = await readActivationRecordState(options)
  if (existing.state === 'unreadable') {
    throw new Error(`Refusing to overwrite this host's orcad activation record: ${existing.reason}`)
  }
  await writeAtomicLoftdRemoteRecord(
    options,
    loftdActivationPath(options.host, options.remoteHome, options.hostLayout),
    serializeLoftdActivationRecord(record)
  )
}
