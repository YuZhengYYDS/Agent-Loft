import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { acquireMigrationLock, type MigrationLockHooks } from './migration-lock'
import { MigrationBlockingError } from './migration-blocking-error'

export { MigrationBlockingError }

export const MIGRATION_RECORD_FILE = 'agent-loft-migrations.json'
export const MIGRATION_LOG_FILE = join('logs', 'agent-loft-migrations.log')

export type MigrationStepContext = {
  /** The folder this run migrates; its record and lock live here. */
  root: string
  log(message: string): void
}

export type MigrationStepResult =
  | { status: 'done' }
  /** A live old process still holds what the step would move; it runs again next start. */
  | { status: 'deferred'; reason: string }

export type MigrationStep<Context extends MigrationStepContext = MigrationStepContext> = {
  id: `1.8.0/${string}`
  run(context: Context): MigrationStepResult | void
}

type FinishedStep = { finishedAt: string; appVersion: string }
type MigrationRecord = { version: 1; steps: Record<string, FinishedStep> }

export type MigrationRunOutcome = {
  /** False when another process kept the migration lock past the wait. */
  locked: boolean
  ran: string[]
  deferred: { id: string; reason: string }[]
  failed: { id: string; error: string }[]
  blocking: { id: string; error: string; logPath: string } | null
}

function readRecord(path: string): MigrationRecord {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<MigrationRecord>
    if (parsed.version === 1 && parsed.steps && typeof parsed.steps === 'object') {
      return { version: 1, steps: parsed.steps }
    }
  } catch {}
  return { version: 1, steps: {} }
}

function writeRecord(path: string, record: MigrationRecord): void {
  const staged = `${path}.${process.pid}.tmp`
  writeFileSync(staged, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600 })
  renameSync(staged, path)
}

export function migrationLogPath(root: string): string {
  return join(root, MIGRATION_LOG_FILE)
}

function createLog(root: string, prefix: string): (message: string) => void {
  return (message) => {
    const line = `${new Date().toISOString()} ${prefix} ${message}`
    console.warn(`[legacy-migration] ${message}`)
    try {
      mkdirSync(join(root, 'logs'), { recursive: true })
      appendFileSync(migrationLogPath(root), `${line}\n`, { mode: 0o600 })
    } catch {}
  }
}

export type RunMigrationsOptions<Context extends MigrationStepContext> = {
  root: string
  appVersion: string
  steps: readonly MigrationStep<Context>[]
  /** Extra fields steps read; `root` and `log` are filled in. */
  context: Omit<Context, keyof MigrationStepContext>
  /** Names the caller in the log (desktop, loftd, cli). */
  caller: string
  lock?: MigrationLockHooks
  now?: () => Date
}

/** Runs the steps `root` has not finished yet, in order, under the migration lock. */
export function runLegacyMigrations<Context extends MigrationStepContext>(
  options: RunMigrationsOptions<Context>
): MigrationRunOutcome {
  const { root, steps } = options
  const outcome: MigrationRunOutcome = {
    locked: false,
    ran: [],
    deferred: [],
    failed: [],
    blocking: null
  }
  const recordPath = join(root, MIGRATION_RECORD_FILE)
  // Most starts have nothing to do; reading the record first skips the lock.
  const finished = readRecord(recordPath).steps
  if (steps.every((step) => finished[step.id])) {
    outcome.locked = true
    return outcome
  }
  const log = createLog(root, `[${options.caller} pid ${process.pid}]`)
  const lock = acquireMigrationLock(root, options.lock)
  if (!lock) {
    log('another process kept the migration lock; trying again next start')
    return outcome
  }
  outcome.locked = true
  try {
    // Read again under the lock: the holder before us may have finished these steps.
    const record = readRecord(recordPath)
    const context = { ...options.context, root, log } as Context
    for (const step of steps) {
      if (record.steps[step.id]) {
        continue
      }
      let result: MigrationStepResult | void
      try {
        result = step.run(context)
      } catch (error) {
        const message = error instanceof Error ? (error.stack ?? error.message) : String(error)
        log(`${step.id} failed: ${message}`)
        if (error instanceof MigrationBlockingError) {
          outcome.blocking = { id: step.id, error: message, logPath: migrationLogPath(root) }
          break
        }
        outcome.failed.push({ id: step.id, error: message })
        continue
      }
      if (result && result.status === 'deferred') {
        log(`${step.id} deferred: ${result.reason}`)
        outcome.deferred.push({ id: step.id, reason: result.reason })
        continue
      }
      record.steps[step.id] = {
        finishedAt: (options.now ?? (() => new Date()))().toISOString(),
        appVersion: options.appVersion
      }
      outcome.ran.push(step.id)
      try {
        writeRecord(recordPath, record)
      } catch (error) {
        // The step is idempotent: it runs again next start.
        log(`could not record ${step.id}: ${String(error)}`)
      }
    }
  } finally {
    lock.release()
  }
  return outcome
}
