// Shared-home locks need explicit operator confirmation: local silence cannot prove a remote holder exited.
import { readdirSync, statSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { createConnection } from 'node:net'
import { hostname } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import {
  acquireLoftdInstanceLock,
  LOFTD_LOCK_FILE_NAMES,
  type LoftdInstanceLockHooks
} from './loftd-instance-lock'
import { parseLoftdInstanceLockRecord, type LoftdLockRecord } from './loftd-instance-lock-record'
import { readBoundedLockFile } from './loftd-instance-lock-reclaim'
import { loftdLockHolderLocality } from './loftd-lock-holder-locality'
import { ORCAD_LOCK_FRESH_MS, loftdLockPeer, loftdLockSelf } from './loftd-lock-clone-machine'
import { loftdDataRootIsOnLocalDisk } from './loftd-data-root-locality'
import { readLoftdProcessIncarnation } from './loftd-process-start-time'
import { hasErrorCode } from '../../daemon/endpoint/identity/daemon-process-inspection'
import { profileStateAccessMachineIdentity } from '../../persistence/profile-state/access/profile-state-access-identity'
import { readRuntimeMetadata } from '../../runtime/rpc/server/runtime-metadata'
import {
  RUNTIME_SOCKET_NAME_REGEX,
  runtimeSocketDirs
} from '../../runtime/rpc/server/runtime-rpc-socket-metadata'
import {
  ORCAD_STALE_LOCK_DATA_ROOT_FLAG,
  LOFTD_STALE_LOCK_RECLAIM_EXIT_CODES,
  type LoftdReclaimHintRuntime,
  type LoftdStaleLockEvidence,
  type LoftdStaleLockReclaimStatus
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-stale-lock-reclaim'

const ENDPOINT_PROBE_TIMEOUT_MS = 1_500

/** Silent requires OS-confirmed absence of a listener; errors leave ownership unknown. */
export type LoftdEndpointProbe = 'answers' | 'silent' | 'unknown'

export type LoftdStaleLockReclaimHooks = {
  now?: () => number
  hostname?: () => string
  bootId?: () => string | null
  bootStartedAtMs?: () => number | null
  machineIdentity?: () => string | null
  dataRootIsOnLocalDisk?: (dataRoot: string) => boolean
  probeEndpoint?: (endpoint: string) => Promise<LoftdEndpointProbe>
  lockHooks?: LoftdInstanceLockHooks
}

export type LoftdStaleLockReclaimResult = {
  status: LoftdStaleLockReclaimStatus
  exitCode: number
  lockPath: string
  message: string
  evidence?: LoftdStaleLockEvidence
}

export async function reclaimStaleLoftdInstanceLock(
  dataRoot: string,
  options: {
    yes: boolean
    expectNonce?: string
    hintRuntime: LoftdReclaimHintRuntime | null
  },
  hooks: LoftdStaleLockReclaimHooks = {}
): Promise<LoftdStaleLockReclaimResult> {
  // A 1.7.0 or older loftd leaves only orcad.lock; both names are checked and reclaimed together.
  const lockPaths = LOFTD_LOCK_FILE_NAMES.map((name) => join(dataRoot, name))
  const present = lockPaths.flatMap((path) => {
    const contents = readBoundedLockFile(path)
    return contents === null && lockIsAbsent(path) ? [] : [{ path, contents }]
  })
  const lockPath = present[0]?.path ?? lockPaths[0]
  const result = (
    status: LoftdStaleLockReclaimStatus,
    message: string,
    evidence?: LoftdStaleLockEvidence
  ): LoftdStaleLockReclaimResult => ({
    status,
    exitCode: LOFTD_STALE_LOCK_RECLAIM_EXIT_CODES[status],
    lockPath,
    message,
    ...(evidence ? { evidence } : {})
  })
  if (present.length === 0) {
    return result(
      'none',
      `No orcad instance lock at ${lockPath}. If a start reported a lock in another data ` +
        `root, re-run with ${ORCAD_STALE_LOCK_DATA_ROOT_FLAG} and the directory it named.`
    )
  }
  const currentBoot = (hooks.bootId ?? currentBootId)()
  const holders: LoftdLockRecord[] = []
  let firstEvidence: LoftdStaleLockEvidence | undefined
  for (const { path, contents } of present) {
    // Permission or I/O errors can hide a lock; only absence permits none.
    if (contents === null) {
      return result('refused', `The lock ${path} cannot be read. Check it by hand.`)
    }
    const holder = parseLoftdInstanceLockRecord(contents)
    if (!holder) {
      return result('refused', `The lock ${path} is not a complete record. Check it by hand.`)
    }
    if (
      holders.length === 0 &&
      options.expectNonce !== undefined &&
      holder.nonce !== options.expectNonce
    ) {
      return result('refused', 'The lock changed after you checked it. Check it again.')
    }
    const check = await checkStaleLock(dataRoot, path, holder, currentBoot, hooks)
    if ('refusal' in check) {
      return result('refused', `${check.refusal} Not reclaiming ${path}.`)
    }
    holders.push(holder)
    firstEvidence ??= check.evidence
  }
  const holder = holders[0]
  const evidence = firstEvidence!
  const reclaimedPaths = present.map(({ path }) => path).join(' and ')
  const found =
    `${holder.role === 'desktop' ? 'The Agent Loft desktop app' : 'orcad'} pid ${evidence.pid} on ` +
    `host ${evidence.host} took ${lockPath} ${evidence.ageMinutes} minutes ago, in boot ` +
    `${evidence.bootId} (this machine is now in boot ${evidence.currentBootId}), and nothing ` +
    'answers on this machine at its endpoints. The host name and boot checks cannot rule out ' +
    'another machine with the same host name that shares this home.'
  if (!options.yes) {
    return result(
      'eligible',
      `${found}\nMake sure no other machine sharing this home runs Agent Loft for this profile, then ` +
        'run the same command again with --yes added.',
      evidence
    )
  }
  try {
    // Normal acquisition rechecks identity and atomically reclaims only this record.
    acquireLoftdInstanceLock(dataRoot, {
      ...hooks.lockHooks,
      reclaimHintRuntime: options.hintRuntime,
      // Also reclaim abandoned reclaimers from earlier boots of this host.
      reclaimConfirmed: (record, role) =>
        role === 'holder'
          ? holders.some((each) => each.nonce === record.nonce)
          : record.host === holder.host && !!record.bootId && record.bootId !== currentBoot
    }).release()
  } catch (error) {
    return result('refused', error instanceof Error ? error.message : String(error), evidence)
  }
  return result(
    'reclaimed',
    `${found}\nReclaimed ${reclaimedPaths}. Agent Loft can start now.`,
    evidence
  )
}

async function checkStaleLock(
  dataRoot: string,
  lockPath: string,
  holder: LoftdLockRecord,
  bootId: string | null,
  hooks: LoftdStaleLockReclaimHooks
): Promise<{ refusal: string } | { evidence: LoftdStaleLockEvidence }> {
  const machineIdentity = (hooks.machineIdentity ?? profileStateAccessMachineIdentity)()
  // Judge as a normal start does, so "a normal start reclaims it" stays true.
  const self = loftdLockSelf(
    { ...(machineIdentity ? { machineIdentity } : {}), ...(bootId ? { bootId } : {}) },
    (hooks.now ?? Date.now)(),
    hooks.bootStartedAtMs?.()
  )
  const locality = loftdLockHolderLocality(loftdLockPeer(holder, lockPath), self, () =>
    (hooks.dataRootIsOnLocalDisk ?? loftdDataRootIsOnLocalDisk)(dataRoot)
  )
  if (locality === 'local') {
    return {
      refusal:
        'This machine can judge this lock itself, so a normal start reclaims it if its holder exited.'
    }
  }
  if (locality === 'foreign') {
    return { refusal: 'The lock was written by another machine (a different machine id).' }
  }
  const host = (hooks.hostname ?? hostname)()
  if (!holder.host) {
    return {
      refusal: 'The lock does not record which host wrote it (an older orcad wrote it).'
    }
  }
  if (holder.host !== host) {
    return { refusal: `The lock was written on host ${holder.host}, not this host (${host}).` }
  }
  if (!holder.bootId || !bootId) {
    return { refusal: 'The lock or this machine has no boot id to compare.' }
  }
  const now = (hooks.now ?? Date.now)()
  const writtenMs = Math.max(Date.parse(holder.acquiredAt), statOrNull(lockPath)?.mtimeMs ?? now)
  if (!(now - writtenMs >= ORCAD_LOCK_FRESH_MS)) {
    return { refusal: `The lock is less than ${ORCAD_LOCK_FRESH_MS / 60_000} minutes old.` }
  }
  const endpoints = await holderEndpoints(dataRoot, holder.pid)
  if (!endpoints) {
    return { refusal: 'The runtime record in the data root cannot be read.' }
  }
  const probe = hooks.probeEndpoint ?? probeLoftdEndpoint
  for (const endpoint of endpoints) {
    const answer = await probe(endpoint)
    if (answer === 'answers') {
      return {
        refusal: `Something on this machine answers at ${endpoint}, so it may still be running.`
      }
    }
    if (answer === 'unknown') {
      return { refusal: `Whether anything answers at ${endpoint} could not be checked.` }
    }
  }
  return {
    evidence: {
      pid: holder.pid,
      host: holder.host,
      bootId: holder.bootId,
      currentBootId: bootId,
      ageMinutes: Math.round((now - writtenMs) / 60_000),
      nonce: holder.nonce
    }
  }
}

/** Null leaves endpoints unverifiable when runtime metadata is unreadable. */
async function holderEndpoints(dataRoot: string, pid: number): Promise<string[] | null> {
  const endpoints = new Set<string>()
  try {
    const metadata = readRuntimeMetadata(dataRoot)
    if (metadata?.pid === pid) {
      for (const transport of metadata.transports ?? []) {
        endpoints.add(transport.endpoint)
      }
    }
    for (const dir of runtimeSocketDirs(dataRoot)) {
      // A long data root relocates the holder's socket; it only listens in a dir this user can read.
      const entries = dir === dataRoot ? readdirSync(dir) : await readdir(dir).catch(() => [])
      entries
        .filter((entry) => RUNTIME_SOCKET_NAME_REGEX.exec(entry)?.[1] === String(pid))
        .forEach((entry) => endpoints.add(join(dir, entry)))
    }
  } catch {
    return null
  }
  return [...endpoints]
}

export function probeLoftdEndpoint(endpoint: string): Promise<LoftdEndpointProbe> {
  let target: { path: string } | { host: string; port: number }
  try {
    const url = /^wss?:\/\//u.test(endpoint) ? new URL(endpoint) : null
    const defaultPort = url?.protocol === 'wss:' ? 443 : 80
    // URL.hostname retains IPv6 brackets, which the socket API rejects.
    target = url
      ? { host: url.hostname.replace(/^\[|\]$/gu, ''), port: Number(url.port || defaultPort) }
      : { path: endpoint }
  } catch {
    return Promise.resolve('unknown')
  }
  return new Promise((resolve) => {
    const socket = createConnection(target)
    const finish = (answer: LoftdEndpointProbe): void => {
      clearTimeout(timer)
      socket.destroy()
      resolve(answer)
    }
    const timer = setTimeout(() => finish('unknown'), ENDPOINT_PROBE_TIMEOUT_MS)
    socket.once('connect', () => finish('answers'))
    socket.once('error', (error: NodeJS.ErrnoException) =>
      finish(error.code === 'ECONNREFUSED' || error.code === 'ENOENT' ? 'silent' : 'unknown')
    )
  })
}

function currentBootId(): string | null {
  return readLoftdProcessIncarnation(process.pid)?.bootId ?? null
}

function lockIsAbsent(path: string): boolean {
  try {
    statSync(path)
    return false
  } catch (error) {
    return hasErrorCode(error, 'ENOENT')
  }
}

function statOrNull(path: string): { mtimeMs: number } | null {
  try {
    return statSync(path)
  } catch {
    return null
  }
}

export function printLoftdStaleLockReclaimResult(
  result: LoftdStaleLockReclaimResult,
  json: boolean
): void {
  if (json) {
    console.log(JSON.stringify(result))
    return
  }
  ;(result.status === 'reclaimed' ? console.log : console.error)(result.message)
}
