// Run the real fence, record and recovery scripts in /bin/sh against a home a 1.7.x desktop set up.
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as ExecCommandModule from '../../ssh/remote-exec/remote-exec-command'

let home = ''

vi.mock('../../ssh/remote-exec/remote-exec-command', async (importOriginal) => {
  const actual = await importOriginal<typeof ExecCommandModule>()
  return {
    ...actual,
    execCommand: async (_conn: unknown, command: string) => {
      try {
        return execFileSync('/bin/sh', ['-c', String(command)], {
          encoding: 'utf8',
          env: { ...process.env, HOME: home }
        })
      } catch (error) {
        const { status, stdout } = error as { status: number; stdout: string }
        throw actual.sshCommandExitError(String(command), status, stdout)
      }
    }
  }
})

import type { LoftdHostTransport } from '../install/loftd-host-transport'
import { getRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  emptyLoftdActivationRecord,
  parseLoftdActivationRecord,
  serializeLoftdActivationRecord,
  withActivatedVersion
} from './loftd-activation-record'
import { readLoftdActivationRecord } from './loftd-activation-record-store'
import { withLoftdActivationLock } from './loftd-activation-lock'
import { LoftdFenceLostError } from './loftd-activation-fence-scope'
import { execLoftdRemote } from '../install/loftd-remote-runtime-control'
import { recoverInterruptedLoftdActivation } from './loftd-activation-recovery'
import { wakeStoppedManagedLoftd } from '../lifecycle/loftd-managed-wake'
import { createLoftdActivationTransaction } from './loftd-activation-transaction-transitions'
import { writeLoftdActivationTransaction } from './loftd-activation-transaction-store'
import {
  legacyLoftdHostView,
  readLegacyLoftdInstall,
  retireAbsentLegacyLoftdInstall,
  retireLegacyLoftdRecord
} from './loftd-host-crossing'
import {
  LEGACY_ACTIVATION_TRANSACTION_DIR,
  LEGACY_DAEMON_ACTIVE_FILE,
  LEGACY_DAEMON_MACHINE_FILE,
  LEGACY_DOT_DIR,
  LEGACY_FENCE_OWNER_FILE,
  LEGACY_REMOTE_DIR,
  LEGACY_SERVER_LAUNCHER_FILE
} from '../../../shared/legacy/orca-persisted-names'
import { LEGACY_LOFTD_INSTALL_MODEL, ORCAD_INSTALL_MODEL } from '../install/remote-install-model'
import { computeRemoteInstallDir } from '../install/remote-versioned-install'
import { LOFT_DOT_DIR, LOFT_HOST_INSTALL_NAMES } from '../../../shared/loft-persisted-names'
import { loftdSnapshotRoomRefusal } from '../host-state/loftd-snapshot-room'
import { captureLoftdStateSnapshotCommand } from '../host-state/loftd-state-snapshot'
import { loftdRemoteBaseDir } from '../install/loftd-remote-windows-node'
import { loftdSnapshotPath } from './loftd-incumbent-recovery'
import { RELAY_INSTALL_LOCK_NAME } from '../../../shared/remote-runtime/relay/relay-install-lock-name'
import {
  loftdMachineHomeProbeCommand,
  parseLoftdMachineHomeProbe
} from '../host-state/loftd-machine-home'

const describeOnPosix = process.platform === 'win32' ? describe.skip : describe
const OLD = '0.1.0+aa01'
const NEW = '0.2.0+bb01'
const LEGACY_FENCE_TOKEN = '11111111-1111-4111-8111-111111111111'
const host = getRemoteHostPlatform('linux-x64')

function options() {
  return {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked execCommand never reads the transport.
    conn: {} as LoftdHostTransport,
    host,
    remoteHome: home,
    nodePath: process.execPath,
    userDataDir: join(home, LEGACY_DOT_DIR),
    bindHost: '127.0.0.1',
    port: 0,
    skipIncumbentLaunch: true
  }
}

const legacyRoot = (): string => join(home, LEGACY_REMOTE_DIR)
const legacyRecordPath = (): string => join(legacyRoot(), LEGACY_DAEMON_ACTIVE_FILE)
const legacyLockDir = (): string =>
  join(legacyRoot(), LEGACY_ACTIVATION_TRANSACTION_DIR, RELAY_INSTALL_LOCK_NAME)
const loftRoot = (): string => join(home, LOFT_HOST_INSTALL_NAMES.remoteDir)
const oldRecord = () => withActivatedVersion(emptyLoftdActivationRecord(), OLD, null, new Date(0))

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'loftd-host-crossing-'))
  mkdirSync(legacyRoot(), { recursive: true })
  mkdirSync(join(home, LEGACY_DOT_DIR), { recursive: true })
  writeFileSync(legacyRecordPath(), serializeLoftdActivationRecord(oldRecord()))
})

afterEach(() => {
  rmSync(home, { recursive: true, force: true })
})

/** What a crashed 1.8.0 crossing leaves: its journal in the new root, the old record retired, the old fence held. */
async function interruptedCrossing(
  phase: 'incumbent-stopped' | 'snapshot-captured' | 'candidate-ready',
  recordBefore = oldRecord()
): Promise<void> {
  mkdirSync(legacyLockDir(), { recursive: true })
  const oldSlot = computeRemoteInstallDir(LEGACY_LOFTD_INSTALL_MODEL, home, OLD)
  mkdirSync(oldSlot, { recursive: true })
  writeFileSync(join(oldSlot, LEGACY_SERVER_LAUNCHER_FILE), '')
  mkdirSync(join(loftRoot(), LOFT_HOST_INSTALL_NAMES.activationTransactionDir), { recursive: true })
  writeFileSync(join(legacyLockDir(), LEGACY_FENCE_OWNER_FILE), LEGACY_FENCE_TOKEN)
  await retireLegacyLoftdRecord(legacyLoftdHostView(options(), home))
  const prepared = createLoftdActivationTransaction({
    transactionId: '22222222-2222-4222-8222-222222222222',
    candidateVersion: NEW,
    recordBefore,
    snapshotDirName: 'pre-0.2.0-1',
    now: new Date(1000),
    crossing: {
      legacyRemoteHome: home,
      legacyFenceToken: LEGACY_FENCE_TOKEN,
      legacyUserDataDir: join(home, LEGACY_DOT_DIR),
      loftUserDataDir: join(home, LOFT_DOT_DIR)
    }
  })
  const recordAfter = withActivatedVersion(emptyLoftdActivationRecord(), NEW, null, new Date(2000))
  await writeLoftdActivationTransaction(
    options(),
    phase === 'candidate-ready'
      ? { ...prepared, phase, recordAfter, snapshot: { dirName: 'pre-0.2.0-1', state: 'empty' } }
      : phase === 'snapshot-captured'
        ? { ...prepared, phase, snapshot: { ...prepared.snapshot, state: 'captured' } }
        : { ...prepared, phase }
  )
}

describeOnPosix('moving a 1.7.x install to the new root', () => {
  it('holds the old fence under the names 1.7.x checks, and every step needs both fences', async () => {
    const legacy = legacyLoftdHostView(options(), home)
    const lost = withLoftdActivationLock(
      legacy,
      () =>
        withLoftdActivationLock(
          options(),
          async () => {
            const owner = join(legacyLockDir(), LEGACY_FENCE_OWNER_FILE)
            expect(readFileSync(owner, 'utf8').trim()).toMatch(/^[0-9a-f-]{36}$/u)
            writeFileSync(owner, 'a-1.7.x-takeover')
            await execLoftdRemote(options(), 'true')
          },
          () => undefined
        ),
      () => undefined
    )
    await expect(lost).rejects.toBeInstanceOf(LoftdFenceLostError)
  })

  it('refuses a move before anything stops unless its root is measured and fits twice', async () => {
    const bin = join(home, 'bin')
    mkdirSync(bin)
    mkdirSync(loftRoot())
    writeFileSync(join(home, LEGACY_DOT_DIR, 'orchestration.db'), '1.7.x rows')
    const du = (script: string) => {
      writeFileSync(join(bin, 'du'), `#!/bin/sh\n${script}\n`)
      chmodSync(join(bin, 'du'), 0o755)
    }
    const savedPath = process.env.PATH
    process.env.PATH = `${bin}:${savedPath}`
    try {
      const room = (scope: 'members' | 'data-root') =>
        loftdSnapshotRoomRefusal(options(), oldRecord(), NEW, scope)
      du('exit 0')
      expect(await room('data-root')).toBeNull()
      // What a deadline that ran out reports.
      du('exit 124')
      expect(await room('data-root')).toContain('could not be measured in time')
      expect(await room('members')).toBeNull()

      // Room for the archive, but not for the second copy a restore extracts beside it.
      const df = execFileSync('df', ['-Pk', home], { encoding: 'utf8' }).trim().split('\n')
      const freeKb = Number(df.at(-1)?.split(/\s+/u)[3])
      du(`printf '%s\\t%s\\n' ${Math.floor(freeKb * 0.6)} "$1"`)
      expect(await room('members')).toBeNull()
      expect(await room('data-root')).toContain('Not enough disk space')
    } finally {
      process.env.PATH = savedPath
    }
  })

  it('retires the old record so a 1.7.x reader refuses it', async () => {
    const legacy = legacyLoftdHostView(options(), home)
    await retireLegacyLoftdRecord(legacy)
    expect(await readLegacyLoftdInstall(legacy)).toEqual({ state: 'retired' })
    // 1.7.x parses records with the same schemaVersion rule.
    const read = parseLoftdActivationRecord(readFileSync(legacyRecordPath(), 'utf8'))
    expect(read.state).toBe('unreadable')
    expect(read.state === 'unreadable' && read.reason).toContain(LOFT_HOST_INSTALL_NAMES.remoteDir)
  })

  it('puts the old install back when an interrupted move had not committed', async () => {
    await interruptedCrossing('incumbent-stopped')
    const result = await recoverInterruptedLoftdActivation(options())
    expect(result).toMatchObject({ outcome: 'recovered', resolution: 'restored-incumbent' })
    expect(await readLegacyLoftdInstall(legacyLoftdHostView(options(), home))).toEqual({
      state: 'live',
      record: oldRecord()
    })
    expect(existsSync(legacyLockDir())).toBe(false)
    expect((await readLoftdActivationRecord(options())).active).toBeNull()
    expect(existsSync(join(loftRoot(), LOFT_HOST_INSTALL_NAMES.activationTransactionDir))).toBe(
      false
    )
  })

  it('a wake on the empty new record recovers an abandoned move, as after an interrupted deploy', async () => {
    await interruptedCrossing('incumbent-stopped')
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the wake reads only the target id.
    const conn = { getTarget: () => ({ id: 'host' }) } as unknown as LoftdHostTransport
    await wakeStoppedManagedLoftd({ ...options(), conn })
    expect(await readLegacyLoftdInstall(legacyLoftdHostView(options(), home))).toEqual({
      state: 'live',
      record: oldRecord()
    })
    expect(existsSync(legacyLockDir())).toBe(false)
  })

  it.each([
    ['an active version', oldRecord()],
    ['no active version', { ...oldRecord(), active: null }]
  ])('restores the 1.7.x root of a record with %s, not the new root', async (_, recordBefore) => {
    // Recovery finds the journal in the new root, so its context names the new data root.
    const loftOptions = { ...options(), userDataDir: join(home, LOFT_DOT_DIR) }
    const legacyData = join(home, LEGACY_DOT_DIR)
    writeFileSync(join(legacyData, 'orchestration.db'), '1.7.x rows')
    await interruptedCrossing('snapshot-captured', recordBefore)
    mkdirSync(computeRemoteInstallDir(ORCAD_INSTALL_MODEL, home, NEW), { recursive: true })
    execFileSync('/bin/sh', [
      '-c',
      captureLoftdStateSnapshotCommand(
        host,
        legacyData,
        loftdSnapshotPath(loftOptions, 'pre-0.2.0-1'),
        loftdRemoteBaseDir(host, home),
        undefined,
        'data-root'
      )
    ])
    writeFileSync(join(legacyData, 'orchestration.db'), '1.8.0 schema')
    writeFileSync(join(legacyData, 'added-by-1.8.0'), '')

    const result = await recoverInterruptedLoftdActivation(loftOptions)

    expect(result).toMatchObject({ outcome: 'recovered', resolution: 'restored-incumbent' })
    expect(readFileSync(join(legacyData, 'orchestration.db'), 'utf8')).toBe('1.7.x rows')
    expect(existsSync(join(legacyData, 'added-by-1.8.0'))).toBe(false)
    expect(await readLegacyLoftdInstall(legacyLoftdHostView(options(), home))).toMatchObject({
      state: 'live'
    })
  })

  it('finishes a committed move and keeps the old install retired, with no 1.7.x rollback', async () => {
    await interruptedCrossing('candidate-ready')
    const result = await recoverInterruptedLoftdActivation(options())
    expect(result).toMatchObject({ outcome: 'recovered', resolution: 'committed' })
    const record = await readLoftdActivationRecord(options())
    expect(record).toMatchObject({ active: NEW, previous: null })
    expect(await readLegacyLoftdInstall(legacyLoftdHostView(options(), home))).toEqual({
      state: 'retired'
    })
    expect(existsSync(legacyLockDir())).toBe(false)
  })

  it('leaves another owner of the old fence in place', async () => {
    await interruptedCrossing('candidate-ready')
    writeFileSync(join(legacyLockDir(), LEGACY_FENCE_OWNER_FILE), 'someone-else')
    await recoverInterruptedLoftdActivation(options())
    expect(readFileSync(join(legacyLockDir(), LEGACY_FENCE_OWNER_FILE), 'utf8')).toBe(
      'someone-else'
    )
  })

  it('reads a machine claim from the old root until the new root has one', async () => {
    const claim = JSON.stringify({ schemaVersion: 1, machineKey: '0123456789abcdef' })
    writeFileSync(join(legacyRoot(), LEGACY_DAEMON_MACHINE_FILE), claim)
    const probe = parseLoftdMachineHomeProbe(
      execFileSync('/bin/sh', ['-c', loftdMachineHomeProbeCommand(host)], {
        encoding: 'utf8',
        env: { ...process.env, HOME: home }
      }),
      host
    )
    expect(probe).toMatchObject({
      claim: { state: 'present', machineKey: '0123456789abcdef' },
      claimInLegacyRoot: true,
      loginHomeInstalled: true
    })
  })
})

describeOnPosix('a host first set up by 1.8.0', () => {
  it('leaves a retired record where a 1.7.x desktop looks, and never overwrites a live one', async () => {
    const legacy = legacyLoftdHostView(options(), home)
    expect((await readLegacyLoftdInstall(legacy)).state).toBe('live')
    await retireAbsentLegacyLoftdInstall(legacy)
    expect((await readLegacyLoftdInstall(legacy)).state).toBe('live')

    rmSync(legacyRoot(), { recursive: true, force: true })
    expect((await readLegacyLoftdInstall(legacy)).state).toBe('absent')
    await retireAbsentLegacyLoftdInstall(legacy)
    const once = readFileSync(legacyRecordPath(), 'utf8')
    expect((await readLegacyLoftdInstall(legacy)).state).toBe('retired')
    await retireAbsentLegacyLoftdInstall(legacy)
    expect(readFileSync(legacyRecordPath(), 'utf8')).toBe(once)
  })

  it('does nothing when the old name is a notice file after a move', async () => {
    const legacy = legacyLoftdHostView(options(), home)
    rmSync(legacyRoot(), { recursive: true, force: true })
    writeFileSync(legacyRoot(), 'moved')
    await retireAbsentLegacyLoftdInstall(legacy)
    expect(readFileSync(legacyRoot(), 'utf8')).toBe('moved')
  })
})
