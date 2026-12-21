// The real prune scripts run in /bin/sh on a temp home; only the slot's stop and launch are faked.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ExecCommandModule from '../../ssh/remote-exec/remote-exec-command'
import type * as RecoverySlotModule from './loftd-recovery-slot'

let home = ''
const launch = vi.fn<() => Promise<unknown>>()
const serve = vi.fn<() => Promise<unknown>>()
const commands: string[] = []

vi.mock('../../ssh/remote-exec/remote-exec-command', async (importOriginal) => {
  const actual = await importOriginal<typeof ExecCommandModule>()
  return {
    ...actual,
    execCommand: async (_conn: unknown, command: string) => {
      commands.push(String(command))
      try {
        return execFileSync('/bin/sh', ['-c', String(command)], { encoding: 'utf8' })
      } catch (error) {
        const { status, stdout } = error as { status: number; stdout: string }
        throw actual.sshCommandExitError(String(command), status, stdout)
      }
    }
  }
})

vi.mock('./loftd-recovery-slot', async (importOriginal) => ({
  ...(await importOriginal<typeof RecoverySlotModule>()),
  stopLoftdSlot: async () => 'stopped',
  launchLoftdSlot: () => launch(),
  ensureLoftdSlotServing: () => serve(),
  slotLiveness: async () => 'DEAD',
  resolveLoftdSlotIdentity: async (_options: unknown, version: string) => ({
    version,
    remoteDir: '/unused',
    buildHash: 'bb01'
  })
}))

import type { LoftdHostTransport } from '../install/loftd-host-transport'
import { getRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { serveCrossedSlotFromLoftDataRoot } from './loftd-crossing-data-root'
import { serveCommittedLoftdVersion } from './loftd-crossing-commit-serve'
import { wakeStoppedManagedLoftd } from '../lifecycle/loftd-managed-wake'
import { emptyLoftdActivationRecord, withActivatedVersion } from './loftd-activation-record'
import { writeLoftdActivationRecord } from './loftd-activation-record-store'
import {
  markCrossingSnapshotForPrune,
  prunePendingCrossingSnapshots
} from './loftd-crossing-snapshot-prune'
import { loftdSnapshotPath } from './loftd-incumbent-recovery'

const describeOnPosix = process.platform === 'win32' ? describe.skip : describe

function options() {
  return {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked execCommand never reads the transport; the wake reads only the target id.
    conn: { getTarget: () => ({ id: 'host' }) } as unknown as LoftdHostTransport,
    host: getRemoteHostPlatform('linux-x64'),
    remoteHome: home,
    nodePath: process.execPath,
    userDataDir: join(home, 'old-root'),
    bindHost: '127.0.0.1',
    port: 0
  }
}

const identity = { version: '0.2.0+bb01', remoteDir: '/unused', buildHash: 'bb01' }

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'loftd-snapshot-prune-'))
  mkdirSync(join(home, 'old-root'))
  launch.mockReset()
  serve.mockReset()
})

afterEach(() => {
  rmSync(home, { recursive: true, force: true })
})

function seedSnapshot(): string {
  const snapshot = loftdSnapshotPath(options(), 'pre-0.2.0-1')
  mkdirSync(snapshot, { recursive: true })
  writeFileSync(join(snapshot, 'state.tar'), 'sealed 1.7.x credentials')
  return snapshot
}

function serverMovesOldRoot(): void {
  rmSync(join(home, 'old-root'), { recursive: true })
  writeFileSync(join(home, 'old-root'), 'moved')
}

describeOnPosix("a committed move's snapshot", () => {
  it('survives a restart that moved the old root and then failed, until a later wake is ready', async () => {
    const snapshot = seedSnapshot()
    launch.mockImplementation(async () => {
      serverMovesOldRoot()
      throw new Error('readiness timed out')
    })
    await serveCrossedSlotFromLoftDataRoot(
      options(),
      identity,
      { loftUserDataDir: join(home, 'new-root') },
      { dirName: 'pre-0.2.0-1' }
    )
    expect(existsSync(join(snapshot, 'state.tar'))).toBe(true)

    await prunePendingCrossingSnapshots(options())
    expect(existsSync(snapshot)).toBe(false)
    expect(readdirSync(dirname(snapshot))).toEqual([])
  })

  it('is dropped once the restart is ready, but never while the old root is a folder', async () => {
    const snapshot = seedSnapshot()
    launch.mockResolvedValue({})
    await serveCrossedSlotFromLoftDataRoot(
      options(),
      identity,
      { loftUserDataDir: join(home, 'new-root') },
      { dirName: 'pre-0.2.0-1' }
    )
    expect(existsSync(join(snapshot, 'state.tar'))).toBe(true)

    serverMovesOldRoot()
    await prunePendingCrossingSnapshots(options())
    expect(existsSync(snapshot)).toBe(false)
  })
  it('is kept by recovery whose server fails, and dropped by recovery whose server is ready', async () => {
    const snapshot = seedSnapshot()
    serverMovesOldRoot()
    const move = { userDataDir: join(home, 'new-root'), snapshotDir: snapshot }
    serve.mockRejectedValueOnce(new Error('readiness timed out'))
    await expect(serveCommittedLoftdVersion(options(), identity.version, move)).rejects.toThrow()
    expect(existsSync(join(snapshot, 'state.tar'))).toBe(true)

    serve.mockResolvedValueOnce({})
    await serveCommittedLoftdVersion(options(), identity.version, move)
    expect(existsSync(snapshot)).toBe(false)
  })

  it('outlives a commit told not to launch, until a managed wake reaches ready', async () => {
    const snapshot = seedSnapshot()
    const move = { userDataDir: join(home, 'new-root'), snapshotDir: snapshot }
    await serveCommittedLoftdVersion(
      { ...options(), skipIncumbentLaunch: true },
      identity.version,
      move
    )
    serverMovesOldRoot()
    expect(existsSync(join(snapshot, 'state.tar'))).toBe(true)

    await writeLoftdActivationRecord(
      options(),
      withActivatedVersion(emptyLoftdActivationRecord(), identity.version, null, new Date(0))
    )
    serve.mockResolvedValue({})
    expect(await wakeStoppedManagedLoftd(options())).toMatchObject({ outcome: 'started' })
    expect(existsSync(snapshot)).toBe(false)
  })
})

describe('on a Windows host', () => {
  it('sends no POSIX mark or prune script', async () => {
    commands.length = 0
    const windows = { ...options(), host: getRemoteHostPlatform('win32-x64') }
    await markCrossingSnapshotForPrune(windows, 'C:\\Users\\u\\snapshot')
    await prunePendingCrossingSnapshots(windows)
    expect(commands).toEqual([])
  })
})
