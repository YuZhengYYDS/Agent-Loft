import { basename, dirname, join } from 'node:path'
import { Worker, type WorkerOptions } from 'node:worker_threads'
import {
  isBunCompiledExecutable,
  isBunVirtualPath
} from '../../shared/runtime/bun-compiled-executable'
import { ensureWorkerSendLedger, releaseWorkerSendLedgerSlot } from './worker-send-ledger'
import type { WorkerThreadRole } from './worker-thread-roles'

/** V8's default CodeRange (512 MB on x64) costs every worker ~600 MB of address space, so a few
 * workers exhaust a `ulimit -v` host (#37538). Worker JIT code stays far below this. */
export const WORKER_CODE_RANGE_MB = 64

/** Cap each worker's nursery to 4 MB per semi-space (matching the daemon's --max-semi-space-size=4)
 * so bursty writers don't grow and retain 32+ MB of idle V8 young-generation slack. */
export const WORKER_MAX_YOUNG_GENERATION_MB = 8

/** Main's isolate and its workers share one V8 cage: an uncapped worker that keeps allocating fills
 * it and aborts the app. Capped, it ends alone with ERR_WORKER_OUT_OF_MEMORY while main has headroom.
 * Measured workers stay under ~100 MB. A launch-time --max-old-space-size V8 flag overrides it. */
export const MAIN_WORKER_HEAP_LIMIT_MB = 512
/** Utility hosts run lightweight workers inside a tighter cap so bursts can't bloat RSS. */
export const UTILITY_WORKER_HEAP_LIMIT_MB = 256

/** Owners of unflushed durable writes: losing one mid-session would drop writes silently. */
const UNCAPPED_MAIN_ROLES: ReadonlySet<WorkerThreadRole> = new Set([
  'orca-bots-db',
  'orca-journal-sql-writer',
  'orca-profile-state-backup',
  'orca-profile-state-writer'
])

/** Utility workers whose real-world corpora legitimately exceed 512 MB (large usage scans, legacy journal imports, full-transcript forks). */
const UNCAPPED_UTILITY_ROLES: ReadonlySet<WorkerThreadRole> = new Set([
  'orca-claude-rewind-transcript',
  'orca-journal-sql-reader',
  'orca-usage-scan'
])

/** Cap workers in Electron main and lightweight utility processes; leave durable writers, heavy corpus roles, and plain CLI/daemon uncapped. */
function defaultHeapLimit(role: WorkerThreadRole): { maxOldGenerationSizeMb?: number } {
  if (UNCAPPED_MAIN_ROLES.has(role)) {
    return {}
  }
  if (process.type === 'browser') {
    return { maxOldGenerationSizeMb: MAIN_WORKER_HEAP_LIMIT_MB }
  }
  if (process.type === 'utility' && !UNCAPPED_UTILITY_ROLES.has(role)) {
    return { maxOldGenerationSizeMb: UTILITY_WORKER_HEAP_LIMIT_MB }
  }
  return {}
}

export type WorkerThreadObserver = {
  /** Runs before construction: a worker copies environment data when it is created. */
  beforeSpawn: () => void
  spawned: (worker: Worker, role: WorkerThreadRole) => void
}

let observer: WorkerThreadObserver | undefined
let moduleMissing: (() => void) | undefined
/** Set once the installed bundle was replaced under this process. */
let bundleReplaced = false

/** Error code of the stand-in worker that replaces a worker the replaced bundle would load. */
export const WORKER_BUNDLE_REPLACED_CODE = 'AGENT_LOFT_BUNDLE_REPLACED'
const MISSING_MODULE_CODES: ReadonlySet<unknown> = new Set([
  'MODULE_NOT_FOUND',
  'ERR_MODULE_NOT_FOUND',
  'ENOENT'
])
const REPLACED_BUNDLE_WORKER = `const error = new Error('Agent Loft was replaced on disk while it ran; quit it and open it again.')
error.code = '${WORKER_BUNDLE_REPLACED_CODE}'
throw error`
/** Thread id per spawned worker; owners may strip every listener (removeAllListeners). */
const spawned = new Map<Worker, number>()

/** Main-process diagnostics watch every worker without this module importing them. */
export function observeWorkerThreads(next: WorkerThreadObserver): void {
  observer = next
}

/** A worker failed to load a module, as one does when the bundle under it was replaced. */
export function onWorkerThreadModuleMissing(listener: () => void): void {
  moduleMissing = listener
}

/** Worker files now come from another build, which can't talk to this process: load none of them. */
export function refuseWorkerThreadsFromReplacedBundle(): void {
  bundleReplaced = true
}

/** Node sets threadId to -1 once the thread is gone, whatever listeners remain. */
function releaseExitedWorkers(): void {
  for (const [worker, threadId] of spawned) {
    if (worker.threadId === -1) {
      spawned.delete(worker)
      releaseWorkerSendLedgerSlot(threadId)
    }
  }
}

export function spawnWorkerThread(
  filename: string | URL,
  options: WorkerOptions & { name: WorkerThreadRole }
): Worker {
  releaseExitedWorkers()
  ensureWorkerSendLedger()
  try {
    observer?.beforeSpawn()
  } catch {
    // Diagnostics never fail a spawn.
  }
  const resolvedFilename =
    !options.eval &&
    typeof filename === 'string' &&
    !isBunVirtualPath(filename) &&
    isBunCompiledExecutable()
      ? join(dirname(process.execPath), basename(filename))
      : filename
  // Fails through the owner's usual worker-error path, without reading the other build's files.
  const replaced = bundleReplaced && !options.eval
  const worker = new Worker(replaced ? REPLACED_BUNDLE_WORKER : resolvedFilename, {
    ...options,
    ...(replaced ? { eval: true } : {}),
    resourceLimits: {
      codeRangeSizeMb: WORKER_CODE_RANGE_MB,
      maxYoungGenerationSizeMb: WORKER_MAX_YOUNG_GENERATION_MB,
      ...defaultHeapLimit(options.name),
      ...options.resourceLimits
    }
  })
  spawned.set(worker, worker.threadId)
  try {
    observer?.spawned(worker, options.name)
  } catch {
    // Diagnostics never fail a spawn.
  }
  // After the observer's listeners, so a failure report still reads this worker's ledger entry.
  worker.once('exit', releaseExitedWorkers)
  const missing = moduleMissing
  if (missing && !replaced) {
    worker.on('error', (error: Error & { code?: unknown }) => {
      if (MISSING_MODULE_CODES.has(error?.code)) {
        missing()
      }
    })
  }
  return worker
}
