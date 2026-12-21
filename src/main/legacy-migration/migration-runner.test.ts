import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_DAEMON_LOCK_FILE,
  LEGACY_MUSE_USAGE_FILE,
  LEGACY_STATS_FILE
} from '../../shared/legacy/orca-persisted-names'
import { MIGRATION_LOCK_FILE } from './migration-lock'
import {
  MigrationBlockingError,
  MIGRATION_RECORD_FILE,
  runLegacyMigrations,
  type MigrationStep
} from './migration-runner'
import { runStartupMigrations } from './startup-migrations'

const roots: string[] = []
const children: ChildProcess[] = []

afterEach(() => {
  for (const child of children.splice(0)) {
    child.kill('SIGKILL')
  }
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'loft-migrations-'))
  roots.push(root)
  return root
}

/** A real process that stays alive until the test ends. */
async function liveProcess(): Promise<number> {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
  children.push(child)
  await new Promise((resolve) => child.once('spawn', resolve))
  return child.pid!
}

async function deadPid(): Promise<number> {
  const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore' })
  await new Promise((resolve) => child.once('exit', resolve))
  return child.pid!
}

function run(root: string, steps: readonly MigrationStep[], waitMs = 0) {
  return runLegacyMigrations({
    root,
    appVersion: '1.8.0',
    steps,
    context: {},
    caller: 'test',
    lock: { waitMs, sleep: () => {} }
  })
}

function recorded(root: string): string[] {
  const record = JSON.parse(readFileSync(join(root, MIGRATION_RECORD_FILE), 'utf8'))
  return Object.keys(record.steps).sort()
}

describe('legacy migration runner', () => {
  it('records finished steps, skips them later and retries a failed step next start', () => {
    const root = tempRoot()
    const calls: string[] = []
    let failOnce = true
    const steps: MigrationStep[] = [
      { id: '1.8.0/a', run: () => void calls.push('a') },
      {
        id: '1.8.0/b',
        run: () => {
          calls.push('b')
          if (failOnce) {
            failOnce = false
            throw new Error('disk full')
          }
        }
      },
      { id: '1.8.0/c', run: () => void calls.push('c') }
    ]

    expect(run(root, steps)).toMatchObject({ ran: ['1.8.0/a', '1.8.0/c'], blocking: null })
    expect(recorded(root)).toEqual(['1.8.0/a', '1.8.0/c'])
    expect(readFileSync(join(root, 'logs', 'agent-loft-migrations.log'), 'utf8')).toContain(
      '1.8.0/b failed'
    )

    expect(run(root, steps).ran).toEqual(['1.8.0/b'])
    expect(run(root, steps).ran).toEqual([])
    expect(calls).toEqual(['a', 'b', 'c', 'b'])
    expect(existsSync(join(root, MIGRATION_LOCK_FILE))).toBe(false)
  })

  it('stops at a blocking step and names the log; a deferred step runs again later', () => {
    const root = tempRoot()
    const steps: MigrationStep[] = [
      { id: '1.8.0/deferred', run: () => ({ status: 'deferred', reason: 'old daemon' }) },
      {
        id: '1.8.0/blocking',
        run: () => {
          throw new MigrationBlockingError('half moved')
        }
      },
      { id: '1.8.0/after', run: () => {} }
    ]

    const outcome = run(root, steps)

    expect(outcome.deferred).toEqual([{ id: '1.8.0/deferred', reason: 'old daemon' }])
    expect(outcome.blocking).toMatchObject({
      id: '1.8.0/blocking',
      logPath: join(root, 'logs', 'agent-loft-migrations.log')
    })
    expect(outcome.ran).toEqual([])
    expect(existsSync(join(root, MIGRATION_RECORD_FILE))).toBe(false)
  })

  it('never runs a step while a live process holds the migration lock', async () => {
    const root = tempRoot()
    writeFileSync(
      join(root, MIGRATION_LOCK_FILE),
      JSON.stringify({ pid: await liveProcess(), host: hostname() })
    )
    let ran = 0
    const steps: MigrationStep[] = [{ id: '1.8.0/a', run: () => void ran++ }]

    expect(run(root, steps)).toMatchObject({ locked: false, ran: [] })
    expect(ran).toBe(0)
    expect(existsSync(join(root, MIGRATION_LOCK_FILE))).toBe(true)
  })

  it('takes over the lock of a dead migrator', async () => {
    const root = tempRoot()
    writeFileSync(
      join(root, MIGRATION_LOCK_FILE),
      JSON.stringify({ pid: await deadPid(), host: hostname() })
    )

    expect(run(root, [{ id: '1.8.0/a', run: () => {} }]).ran).toEqual(['1.8.0/a'])
  })

  it('skips steps the previous lock holder finished while it waited', async () => {
    const root = tempRoot()
    const lockPath = join(root, MIGRATION_LOCK_FILE)
    writeFileSync(lockPath, JSON.stringify({ pid: await liveProcess(), host: hostname() }))
    let ran = 0
    const outcome = runLegacyMigrations({
      root,
      appVersion: '1.8.0',
      steps: [{ id: '1.8.0/a', run: () => void ran++ }],
      context: {},
      caller: 'test',
      lock: {
        waitMs: 60_000,
        // The other migrator finishes the step and releases while this one waits.
        sleep: () => {
          writeFileSync(
            join(root, MIGRATION_RECORD_FILE),
            JSON.stringify({ version: 1, steps: { '1.8.0/a': { finishedAt: '', appVersion: '' } } })
          )
          rmSync(lockPath)
        }
      }
    })

    expect(outcome).toMatchObject({ locked: true, ran: [] })
    expect(ran).toBe(0)
  })
})

describe('a profile a live 1.7.x process still uses', () => {
  async function profileWithOldDaemon(names?: string) {
    const userData = tempRoot()
    const homeDir = tempRoot()
    writeFileSync(join(userData, LEGACY_STATS_FILE), '{"stats":1}')
    writeFileSync(join(userData, LEGACY_MUSE_USAGE_FILE), '{"muse":1}')
    writeFileSync(
      join(userData, LEGACY_DAEMON_LOCK_FILE),
      JSON.stringify({ pid: await liveProcess(), host: hostname(), role: 'orcad', names })
    )
    return { userData, homeDir }
  }

  it('defers the profile moves, leaves every old file in place and moves them once it exits', async () => {
    const { userData, homeDir } = await profileWithOldDaemon()

    const first = runStartupMigrations({ userDataPath: userData, caller: 'desktop', homeDir })

    const profileSteps = [
      '1.8.0/profile-files',
      '1.8.0/codex-home-files',
      '1.8.0/codex-hooks-backup',
      '1.8.0/plugin-marketplace-ids',
      '1.8.0/plugin-tree-hash',
      '1.8.0/databases',
      '1.8.0/journal-item-ids',
      '1.8.0/browser-partitions',
      '1.8.0/ephemeral-vm-values',
      '1.8.0/property-keys',
      '1.8.0/workspace-folders'
    ]
    expect(first.profile.deferred.map((step) => step.id)).toEqual(profileSteps)
    expect(readFileSync(join(userData, LEGACY_MUSE_USAGE_FILE), 'utf8')).toBe('{"muse":1}')
    expect(existsSync(join(userData, 'agent-loft-muse-usage.json'))).toBe(false)

    rmSync(join(userData, LEGACY_DAEMON_LOCK_FILE))
    const second = runStartupMigrations({ userDataPath: userData, caller: 'desktop', homeDir })

    expect(second.profile.ran).toEqual(profileSteps)
    expect(existsSync(join(userData, LEGACY_MUSE_USAGE_FILE))).toBe(false)
    expect(readFileSync(join(userData, 'agent-loft-muse-usage.json'), 'utf8')).toBe('{"muse":1}')
    expect(readFileSync(join(userData, 'agent-loft-stats.json'), 'utf8')).toBe('{"stats":1}')
  })

  it('does not wait for a 1.8.0 holder', async () => {
    const { userData, homeDir } = await profileWithOldDaemon('1.8.0')

    const result = runStartupMigrations({ userDataPath: userData, caller: 'desktop', homeDir })

    expect(result.profile.ran).toContain('1.8.0/profile-files')
  })

  it('the CLI leaves a profile any running app owns to that app', async () => {
    const { userData, homeDir } = await profileWithOldDaemon('1.8.0')

    const result = runStartupMigrations({ userDataPath: userData, caller: 'cli', homeDir })

    expect(result.profile.ran).toEqual([])
    expect(existsSync(join(userData, LEGACY_MUSE_USAGE_FILE))).toBe(true)
  })
})
