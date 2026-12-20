import { LOFT_LOFTD_LIFECYCLE_NAMES } from '../../../shared/loft-persisted-names'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type * as NodeFs from 'node:fs'
import type * as NodeFsPromises from 'node:fs/promises'
import {
  acquireLoftdInstanceLock,
  LEGACY_LOFTD_LOCK_FILE_NAME,
  ORCAD_LOCK_FILE_NAME,
  type LoftdInstanceLockHooks
} from './loftd-instance-lock'
import { readLoftdInstanceLockRecord, type LoftdLockRecord } from './loftd-instance-lock-record'

// Inject a contender immediately after canonical-lock rename.
const afterLockRename = vi.hoisted((): { next: (() => void) | null; failNext: boolean } => ({
  next: null,
  failNext: false
}))
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeFs>()
  return {
    ...actual,
    renameSync: (from: NodeFs.PathLike, to: NodeFs.PathLike) => {
      if (afterLockRename.failNext && String(from).endsWith('agent-loft-daemon.lock')) {
        afterLockRename.failNext = false
        throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' })
      }
      actual.renameSync(from, to)
      const contender = afterLockRename.next
      if (contender && String(from).endsWith('agent-loft-daemon.lock')) {
        afterLockRename.next = null
        contender()
      }
    }
  }
})

// The heartbeat reads the lock asynchronously; tests wait for its pending stats to settle.
const pendingLockStats = vi.hoisted((): Promise<unknown>[] => [])
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeFsPromises>()
  return {
    ...actual,
    stat: (...args: Parameters<typeof actual.stat>) => {
      const result = actual.stat(...args)
      pendingLockStats.push(result.catch(() => {}))
      return result
    }
  }
})

const roots: string[] = []

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'orcad-lock-'))
  roots.push(root)
  return root
}

function hooks(overrides: LoftdInstanceLockHooks = {}): LoftdInstanceLockHooks {
  return {
    identity: () => 'uid-1000',
    version: () => '1.0.0-test',
    startedAtMs: () => 1_000,
    incarnation: () => null,
    holderIdentity: () => 'matches',
    processIsAlive: () => false,
    machineIdentity: () => 'machine-a',
    dataRootIsOnLocalDisk: () => true,
    ...overrides
  }
}

function persistedRecord(overrides: Partial<LoftdLockRecord> = {}): LoftdLockRecord {
  return {
    pid: 424242,
    startedAtMs: 1,
    identity: 'uid-1000',
    version: '1.0.0-test',
    acquiredAt: '2026-01-01T00:00:00.000Z',
    nonce: 'stale',
    ...overrides
  }
}

afterEach(() => {
  afterLockRename.next = null
  afterLockRename.failNext = false
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

describe('acquireOrcadInstanceLock', () => {
  it('refuses while a live 1.7.0 host holds orcad.lock, and takes neither lock', () => {
    const root = makeRoot()
    const legacy = JSON.stringify(persistedRecord())
    writeFileSync(join(root, LEGACY_LOFTD_LOCK_FILE_NAME), legacy)
    expect(() => acquireLoftdInstanceLock(root, hooks({ processIsAlive: () => true }))).toThrow(
      expect.objectContaining({ code: 'loftd_instance_lock_held' })
    )
    expect(readdirSync(root)).toEqual([LEGACY_LOFTD_LOCK_FILE_NAME])
    expect(readFileSync(join(root, LEGACY_LOFTD_LOCK_FILE_NAME), 'utf8')).toBe(legacy)
  })

  it('holds orcad.lock too, so a 1.7.0 host started during the upgrade is refused', () => {
    const root = makeRoot()
    const lock = acquireLoftdInstanceLock(root, hooks())
    expect(lock.path).toBe(join(root, ORCAD_LOCK_FILE_NAME))
    expect(readdirSync(root).sort()).toEqual([ORCAD_LOCK_FILE_NAME, LEGACY_LOFTD_LOCK_FILE_NAME])
    // 1.7.0 checks only orcad.lock, with the same acquire logic.
    expect(readLoftdInstanceLockRecord(join(root, LEGACY_LOFTD_LOCK_FILE_NAME))?.pid).toBe(
      process.pid
    )
    expect(() =>
      acquireLoftdInstanceLock(
        root,
        hooks({ processIsAlive: () => true, identity: () => 'uid-1000' })
      )
    ).toThrow(expect.objectContaining({ code: 'loftd_instance_lock_held' }))
    lock.release()
    expect(readdirSync(root)).toEqual([])
  })

  it('reclaims both names after a 1.7.0 host exited', () => {
    const root = makeRoot()
    writeFileSync(join(root, LEGACY_LOFTD_LOCK_FILE_NAME), JSON.stringify(persistedRecord()))
    const lock = acquireLoftdInstanceLock(root, hooks())
    expect(readLoftdInstanceLockRecord(join(root, LEGACY_LOFTD_LOCK_FILE_NAME))?.pid).toBe(
      process.pid
    )
    lock.release()
    expect(readdirSync(root)).toEqual([])
  })

  it('keeps a live holder whose ticks match though its btime-derived start time drifted', () => {
    const root = makeRoot()
    const incarnation = { linuxStartTicks: '1234', bootId: 'boot-a' }
    writeFileSync(
      join(root, ORCAD_LOCK_FILE_NAME),
      JSON.stringify(persistedRecord({ startedAtMs: 1_000, ...incarnation }))
    )
    const drifted = {
      processIsAlive: () => true,
      holderIdentity: undefined,
      startedAtMs: () => 158_000,
      incarnation: () => incarnation
    }
    expect(() => acquireLoftdInstanceLock(root, hooks(drifted))).toThrow(
      expect.objectContaining({ code: 'loftd_instance_lock_held' })
    )
    const reused = { ...drifted, incarnation: () => ({ ...incarnation, linuxStartTicks: '9' }) }
    expect(acquireLoftdInstanceLock(root, hooks(reused)).record.nonce).not.toBe('stale')
  })

  it('does not displace a successor published between stale inspection and reclaim', () => {
    const root = makeRoot()
    const lockPath = join(root, ORCAD_LOCK_FILE_NAME)
    const successor = persistedRecord({ pid: 777, startedAtMs: 2, nonce: 'successor' })
    writeFileSync(lockPath, JSON.stringify(persistedRecord()))
    let raced = false
    const lockHooks = hooks({
      processIsAlive: () => {
        if (!raced) {
          raced = true
          // Replace after liveness inspection but before the reclaiming rename.
          const displacedPath = `${lockPath}.displaced`
          renameSync(lockPath, displacedPath)
          writeFileSync(lockPath, JSON.stringify(successor), { flag: 'wx', mode: 0o600 })
        }
        return false
      }
    })

    expect(() => acquireLoftdInstanceLock(root, lockHooks)).toThrow(
      expect.objectContaining({ code: 'loftd_instance_lock_held' })
    )
    expect(JSON.parse(readFileSync(lockPath, 'utf8')).nonce).toBe('successor')
  })

  it('never reclaims a lock held by a different identity, even a dead one', () => {
    const root = makeRoot()
    writeFileSync(
      join(root, ORCAD_LOCK_FILE_NAME),
      JSON.stringify(persistedRecord({ identity: 'uid-2000', nonce: 'other' }))
    )
    expect(() => acquireLoftdInstanceLock(root, hooks({ processIsAlive: () => false }))).toThrow(
      expect.objectContaining({ code: 'loftd_instance_lock_foreign_identity' })
    )
  })

  it('does not delete a record that a later instance already replaced', () => {
    const root = makeRoot()
    const lock = acquireLoftdInstanceLock(root, hooks())
    writeFileSync(
      lock.path,
      JSON.stringify(persistedRecord({ pid: 777, startedAtMs: 2, nonce: 'successor' }))
    )
    lock.release()
    expect(JSON.parse(readFileSync(lock.path, 'utf8')).nonce).toBe('successor')
  })
  it('fails closed when the existing lock is not a regular file', () => {
    const root = makeRoot()
    mkdirSync(join(root, ORCAD_LOCK_FILE_NAME))

    expect(() => acquireLoftdInstanceLock(root, hooks())).toThrow(
      expect.objectContaining({ code: 'loftd_instance_lock_unreadable' })
    )
  })

  it('fails closed without reading an oversized lock into memory', () => {
    const root = makeRoot()
    const lockPath = join(root, ORCAD_LOCK_FILE_NAME)
    writeFileSync(lockPath, 'x'.repeat(64 * 1024 + 1))

    expect(() => acquireLoftdInstanceLock(root, hooks())).toThrow(
      expect.objectContaining({ code: 'loftd_instance_lock_unreadable' })
    )
    expect(statSync(lockPath).size).toBe(64 * 1024 + 1)
  })

  it.runIf(process.platform !== 'win32')(
    'tightens a group/world-accessible data root rather than refusing when it can',
    () => {
      const root = makeRoot()
      chmodSync(root, 0o755)
      acquireLoftdInstanceLock(root, hooks())
      expect(statSync(root).mode & 0o777).toBe(0o700)
    }
  )

  // Root owns /tmp, so this wrong-owner fixture requires a non-root caller.
  it.runIf(process.platform !== 'win32' && process.getuid?.() !== 0)(
    'refuses a data root owned by another uid',
    () => {
      const root = makeRoot()
      expect(() => acquireLoftdInstanceLock('/tmp', hooks())).toThrow(
        expect.objectContaining({ code: 'loftd_data_root_wrong_owner' })
      )
      expect(acquireLoftdInstanceLock(root, hooks()).record.identity).toBe('uid-1000')
    }
  )

  it('never judges a holder on another machine by a PID this machine issued', () => {
    const root = makeRoot()
    const lockPath = join(root, ORCAD_LOCK_FILE_NAME)
    const remote = persistedRecord({ nonce: 'machine-b', machineIdentity: 'machine-b' })
    writeFileSync(lockPath, JSON.stringify(remote))
    for (const role of [LOFT_LOFTD_LIFECYCLE_NAMES.lockRole, 'desktop'] as const) {
      expect(() => acquireLoftdInstanceLock(root, hooks({ role }))).toThrow(
        expect.objectContaining({
          code: 'loftd_instance_lock_holder_unverifiable',
          message: expect.stringContaining('from another machine')
        })
      )
    }
    expect(readLoftdInstanceLockRecord(lockPath)?.nonce).toBe('machine-b')
    expect(readdirSync(root)).toEqual([ORCAD_LOCK_FILE_NAME])

    writeFileSync(lockPath, JSON.stringify({ ...remote, machineIdentity: 'machine-a' }))
    const lock = acquireLoftdInstanceLock(root, hooks())
    expect(readLoftdInstanceLockRecord(lockPath)).toMatchObject({
      nonce: lock.record.nonce,
      machineIdentity: 'machine-a'
    })
  })

  it('never lets a confirmed reclaim take a lock another machine id holds', () => {
    const root = makeRoot()
    const lockPath = join(root, ORCAD_LOCK_FILE_NAME)
    writeFileSync(lockPath, JSON.stringify(persistedRecord({ machineIdentity: 'machine-b' })))
    expect(() => acquireLoftdInstanceLock(root, hooks({ reclaimConfirmed: () => true }))).toThrow(
      expect.objectContaining({ code: 'loftd_instance_lock_holder_unverifiable' })
    )
    expect(readLoftdInstanceLockRecord(lockPath)?.nonce).toBe('stale')
  })

  it('reclaims a record naming no machine only when it is provably from this one', () => {
    const root = makeRoot()
    const lockPath = join(root, ORCAD_LOCK_FILE_NAME)
    writeFileSync(lockPath, JSON.stringify(persistedRecord({ bootId: 'boot-1' })))
    const shared = { dataRootIsOnLocalDisk: () => false }
    expect(() => acquireLoftdInstanceLock(root, hooks(shared))).toThrow(
      expect.objectContaining({ code: 'loftd_instance_lock_holder_unverifiable' })
    )
    expect(() =>
      acquireLoftdInstanceLock(root, hooks({ ...shared, machineIdentity: () => null }))
    ).toThrow(expect.objectContaining({ code: 'loftd_instance_lock_holder_unverifiable' }))
    expect(readLoftdInstanceLockRecord(lockPath)?.nonce).toBe('stale')

    const sameBoot = hooks({
      ...shared,
      incarnation: () => ({ linuxStartTicks: '1', bootId: 'boot-1' })
    })
    acquireLoftdInstanceLock(root, sameBoot).release()
    writeFileSync(lockPath, JSON.stringify(persistedRecord()))
    expect(acquireLoftdInstanceLock(root, hooks()).record.machineIdentity).toBe('machine-a')
  })

  it('admits one owner when reclaimers of the same stale lock interleave', () => {
    const root = makeRoot()
    const lockPath = join(root, ORCAD_LOCK_FILE_NAME)
    writeFileSync(lockPath, JSON.stringify(persistedRecord()))
    const owners: { record: LoftdLockRecord }[] = []
    const failures: unknown[] = []
    const attempt = (lockHooks: LoftdInstanceLockHooks): void => {
      try {
        owners.push(acquireLoftdInstanceLock(root, lockHooks))
      } catch (error) {
        failures.push(error)
      }
    }
    let raced = false
    // B replaces A’s inspected stale lock; C races the vacant path if B’s live lock is renamed.
    attempt(
      hooks({
        processIsAlive: () => {
          if (!raced) {
            raced = true
            attempt(hooks())
            afterLockRename.next = () => attempt(hooks())
          }
          return false
        }
      })
    )

    expect(owners).toHaveLength(1)
    expect(readLoftdInstanceLockRecord(lockPath)?.nonce).toBe(owners[0]?.record.nonce)
    expect(failures).toEqual([expect.objectContaining({ code: 'loftd_instance_lock_held' })])
    expect(readdirSync(root).sort()).toEqual([ORCAD_LOCK_FILE_NAME, LEGACY_LOFTD_LOCK_FILE_NAME])
  })

  it.runIf(process.platform !== 'win32')(
    "leaves the desktop profile's permissions as they were",
    () => {
      const root = makeRoot()
      chmodSync(root, 0o755)
      const restricted: string[] = []
      acquireLoftdInstanceLock(root, hooks({ role: 'desktop' })).release()
      acquireLoftdInstanceLock(
        root,
        hooks({
          role: 'desktop',
          platform: 'win32',
          restrictWindowsDataRoot: (path) => restricted.push(path) > 0
        })
      ).release()
      expect(restricted).toEqual([])
      expect(statSync(root).mode & 0o777).toBe(0o755)
    }
  )
})

describe('instance lock heartbeat', () => {
  async function withHeartbeat(run: () => Promise<void>): Promise<void> {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    try {
      await run()
    } finally {
      vi.useRealTimers()
    }
  }

  async function settleLockStats(): Promise<void> {
    do {
      await Promise.all(pendingLockStats.splice(0))
      await new Promise<void>((resolve) => setImmediate(resolve))
    } while (pendingLockStats.length > 0)
  }

  it('restores a lock removed while held, so a second starter is still refused', () =>
    withHeartbeat(async () => {
      const root = makeRoot()
      const onExclusivityLost = vi.fn()
      const lock = acquireLoftdInstanceLock(root, hooks({ onExclusivityLost }))
      rmSync(lock.path)
      vi.advanceTimersByTime(60_000)
      await vi.waitFor(() =>
        expect(readLoftdInstanceLockRecord(lock.path)?.nonce).toBe(lock.record.nonce)
      )
      expect(() => acquireLoftdInstanceLock(root, hooks({ processIsAlive: () => true }))).toThrow(
        expect.objectContaining({ code: 'loftd_instance_lock_held' })
      )
      expect(onExclusivityLost).not.toHaveBeenCalled()
      lock.release()
    }))

  it('does not restore a lock released while the beat was still reading it', () =>
    withHeartbeat(async () => {
      const root = makeRoot()
      const lock = acquireLoftdInstanceLock(root, hooks())
      rmSync(lock.path)
      vi.advanceTimersByTime(60_000)
      lock.release()
      await settleLockStats()
      expect(readLoftdInstanceLockRecord(lock.path)).toBeNull()
    }))

  it('yields once another process holds the lock, leaving its record alone', () =>
    withHeartbeat(async () => {
      const root = makeRoot()
      const onExclusivityLost = vi.fn()
      const lock = acquireLoftdInstanceLock(root, hooks({ onExclusivityLost }))
      rmSync(lock.path)
      const successor = acquireLoftdInstanceLock(root, hooks())
      vi.advanceTimersByTime(2 * 60_000)
      await vi.waitFor(() => expect(onExclusivityLost).toHaveBeenCalledOnce())
      lock.release()
      expect(readLoftdInstanceLockRecord(lock.path)?.nonce).toBe(successor.record.nonce)
      successor.release()
    }))
})
