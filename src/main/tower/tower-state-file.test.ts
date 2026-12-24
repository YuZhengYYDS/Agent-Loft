import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { TowerState } from '../../shared/tower/tower-state-contract'
import { TowerService } from './tower-service'
import { createTowerStateFile } from './tower-state-file'

const EMPTY: TowerState = {
  schemaVersion: 1,
  revision: 0,
  nextEmployeeNo: 1,
  commanderMemberId: null,
  commanderSince: null,
  commanderChosenByOwner: false,
  members: [],
  acceptedRequests: [],
  listingReadAt: {}
}

// 2026-12-22T08:09:10.123Z
const NOW = 1797926950123
const STAMP = '20261222T080910123Z'

let dir: string
let file: string
let logged: string[]
let reasons: unknown[]

function bot(
  memberId: string,
  employeeNo: number,
  botId: string,
  seat: { floor: number; seat: number } | null
) {
  return {
    memberId,
    employeeNo,
    source: { kind: 'bot', hostId: 'h1', botId },
    presence: 'active',
    seat,
    lastSeat: null,
    joinedAt: 1,
    lastKnownName: memberId,
    roleOverride: null,
    profile: null
  }
}

function sessionMember(
  memberId: string,
  employeeNo: number,
  presence: 'active' | 'removed',
  seat: { floor: number; seat: number } | null,
  sessionKeys: string[]
) {
  return {
    ...bot(memberId, employeeNo, 'unused', seat),
    source: { kind: 'session', hostId: 'h1', worktreeId: 'w1', agent: 'codex', sessionKeys },
    presence,
    profile: { name: memberId, avatar: null, avatarColor: null, avatarOutfit: null }
  }
}

function storage(write?: (path: string, contents: string) => Promise<void>) {
  return createTowerStateFile(file, {
    now: () => NOW,
    log: (message, detail) => {
      logged.push(message)
      reasons.push(detail)
    },
    ...(write ? { write } : {})
  })
}

async function service(write?: (path: string, contents: string) => Promise<void>) {
  let ids = 0
  const file = storage(write)
  return new TowerService(await file.load(), {
    storage: file,
    broadcast: () => {},
    now: () => 1000,
    newId: () => `m${++ids}`,
    log: (message) => logged.push(message)
  })
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tower-state-'))
  file = join(dir, 'tower-state.json')
  logged = []
  reasons = []
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('tower state file', () => {
  it('starts empty without a file and writes none until something changes', async () => {
    expect((await service()).getState()).toEqual(EMPTY)
    expect(readdirSync(dir)).toEqual([])
  })

  it('gives a restarted service the state the last one saved', async () => {
    const first = await service()
    await first.apply({ type: 'add-bot', requestId: 'q1', hostId: 'h1', botId: 'b1', name: 'Ada' })
    await first.apply({
      type: 'add-session',
      requestId: 'q0',
      source: {
        kind: 'session',
        hostId: 'h1',
        worktreeId: 'w1',
        agent: 'codex',
        sessionKeys: ['k1']
      },
      profile: { name: 'Solo', avatar: null, avatarColor: null, avatarOutfit: null },
      role: 'Reviewer'
    })
    await first.apply({ type: 'remove', requestId: 'q2', memberId: 'm1' })

    const expected: TowerState = {
      schemaVersion: 1,
      revision: 3,
      nextEmployeeNo: 3,
      commanderMemberId: null,
      commanderSince: null,
      commanderChosenByOwner: false,
      members: [
        {
          memberId: 'm1',
          employeeNo: 1,
          source: { kind: 'bot', hostId: 'h1', botId: 'b1' },
          presence: 'removed',
          seat: null,
          lastSeat: { floor: 1, seat: 0 },
          joinedAt: 1000,
          lastKnownName: 'Ada',
          roleOverride: null,
          profile: null
        },
        {
          memberId: 'm2',
          employeeNo: 2,
          source: {
            kind: 'session',
            hostId: 'h1',
            worktreeId: 'w1',
            agent: 'codex',
            sessionKeys: ['k1']
          },
          presence: 'active',
          seat: { floor: 1, seat: 2 },
          lastSeat: null,
          joinedAt: 1000,
          lastKnownName: 'Solo',
          roleOverride: 'Reviewer',
          profile: { name: 'Solo', avatar: null, avatarColor: null, avatarOutfit: null }
        }
      ],
      acceptedRequests: [
        { requestId: 'q1', memberId: 'm1' },
        { requestId: 'q0', memberId: 'm2' },
        { requestId: 'q2', memberId: 'm1' }
      ],
      listingReadAt: {}
    }
    expect((await service()).getState()).toEqual(expected)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(logged).toEqual([])
  })

  it('leaves the saved file whole and no partial file when a write is interrupted', async () => {
    await (
      await service()
    ).apply({ type: 'add-bot', requestId: 'q3', hostId: 'h1', botId: 'b1', name: 'Ada' })
    const saved = readFileSync(file, 'utf8')

    const failing = await service(async () => {
      throw new Error('interrupted')
    })
    await expect(
      failing.apply({ type: 'add-bot', requestId: 'q4', hostId: 'h1', botId: 'b2', name: 'Bo' })
    ).rejects.toThrow('The tower state could not be saved')
    expect(readFileSync(file, 'utf8')).toBe(saved)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect((await service()).getState().revision).toBe(1)
  })

  // Windows retries a refused rename for a while first.
  it.skipIf(process.platform === 'win32')(
    'leaves no temp file when the real atomic write cannot finish',
    async () => {
      // A folder under the target name makes the final rename fail after the temp file is written.
      const blocked = join(dir, 'blocked')
      mkdirSync(join(blocked, 'tower-state.json', 'inner'), { recursive: true })
      const target = createTowerStateFile(join(blocked, 'tower-state.json'))
      await expect(target.save(EMPTY)).rejects.toThrow()
      expect(readdirSync(blocked)).toEqual(['tower-state.json'])
    }
  )

  it('serves a sound file as it is, without writing or logging', async () => {
    const bytes = JSON.stringify({
      ...EMPTY,
      revision: 4,
      nextEmployeeNo: 2,
      members: [bot('m1', 1, 'b1', { floor: 1, seat: 0 })],
      acceptedRequests: [{ requestId: 'q1', memberId: 'm1' }],
      listingReadAt: { h1: 1700000000000 }
    })
    writeFileSync(file, bytes)
    const state = (await service()).getState()
    expect(state.revision).toBe(4)
    expect(state.members[0].seat).toEqual({ floor: 1, seat: 0 })
    expect(state.listingReadAt).toEqual({ h1: 1700000000000 })
    expect(readFileSync(file, 'utf8')).toBe(bytes)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(logged).toEqual([])
  })

  it('repairs a file from before commanderSince to null, saves it once, and changes nothing at a second start', async () => {
    // As a build before the field wrote it: a commander in post, no start of term.
    const before = {
      schemaVersion: 1,
      revision: 4,
      nextEmployeeNo: 3,
      commanderMemberId: 'm1',
      commanderChosenByOwner: true,
      members: [bot('m1', 1, 'b1', null), bot('m2', 2, 'b2', { floor: 1, seat: 0 })],
      acceptedRequests: [],
      listingReadAt: {}
    }
    writeFileSync(file, JSON.stringify(before))
    const writes: string[] = []
    const counted = storage(async (path, contents) => {
      writes.push(contents)
      writeFileSync(path, contents)
    })
    const expected = { ...before, revision: 5, commanderSince: null }
    expect(await counted.load()).toEqual(expected)
    expect(writes).toHaveLength(1)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(expected)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])

    const bytes = readFileSync(file, 'utf8')
    expect(await counted.load()).toEqual(expected)
    expect(writes).toHaveLength(1)
    expect(readFileSync(file, 'utf8')).toBe(bytes)
  })

  it('drops a start of term left behind with no commander, and keeps a recorded one', async () => {
    writeFileSync(file, JSON.stringify({ ...EMPTY, revision: 2, commanderSince: 1700000000000 }))
    expect(await storage().load()).toEqual({ ...EMPTY, revision: 3, commanderSince: null })

    const recorded = {
      ...EMPTY,
      revision: 7,
      nextEmployeeNo: 2,
      commanderMemberId: 'm1',
      commanderSince: 1700000000000,
      members: [bot('m1', 1, 'b1', null)]
    }
    writeFileSync(file, JSON.stringify(recorded))
    expect(await storage().load()).toEqual(recorded)
  })

  it('repairs a file that can be repaired and has it on disk before the first read', async () => {
    writeFileSync(
      file,
      JSON.stringify({
        ...EMPTY,
        revision: 4,
        nextEmployeeNo: 7,
        commanderMemberId: 'gone',
        members: [
          bot('m1', 1, 'b1', { floor: 1, seat: 0 }),
          bot('m2', 2, 'b2', null),
          { ...bot('m3', 3, 'b3', { floor: 1, seat: 3 }), presence: 'removed' },
          sessionMember('m4', 4, 'active', { floor: 1, seat: 4 }, ['k1', 'k1', ' ']),
          sessionMember('m5', 5, 'removed', null, ['k1', 'k2']),
          { ...bot('m6', 6, 'b6', { floor: 2, seat: 0 }), presence: 'retired' }
        ],
        acceptedRequests: [
          { requestId: 'q1', memberId: 'm1' },
          { requestId: 'q2', memberId: 'gone' }
        ]
      })
    )
    const repaired = {
      schemaVersion: 1,
      revision: 5,
      nextEmployeeNo: 7,
      commanderMemberId: null,
      commanderSince: null,
      commanderChosenByOwner: false,
      members: [
        bot('m1', 1, 'b1', { floor: 1, seat: 0 }),
        bot('m2', 2, 'b2', { floor: 1, seat: 2 }),
        {
          ...bot('m3', 3, 'b3', null),
          presence: 'removed',
          lastSeat: { floor: 1, seat: 3 }
        },
        sessionMember('m4', 4, 'active', { floor: 1, seat: 4 }, ['k1']),
        sessionMember('m5', 5, 'removed', null, ['k2']),
        {
          ...bot('m6', 6, 'b6', null),
          presence: 'retired',
          lastSeat: { floor: 2, seat: 0 }
        }
      ],
      acceptedRequests: [{ requestId: 'q1', memberId: 'm1' }],
      listingReadAt: {}
    }
    expect((await service()).getState()).toEqual(repaired)
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(repaired)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(logged).toEqual([`[tower] ${file} was repaired on load and saved (now revision 5)`])

    logged = []
    expect((await service()).getState()).toEqual(repaired)
    expect(logged).toEqual([])
  })

  it('leaves a file where two active members hold one session key on a host in place', async () => {
    const bytes = JSON.stringify({
      ...EMPTY,
      revision: 4,
      nextEmployeeNo: 3,
      members: [
        sessionMember('m1', 1, 'active', { floor: 1, seat: 0 }, ['k1']),
        sessionMember('m2', 2, 'active', { floor: 1, seat: 2 }, ['k9', 'k1'])
      ]
    })
    writeFileSync(file, bytes)
    expect((await service()).getState()).toEqual(EMPTY)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(readFileSync(file, 'utf8')).toBe(bytes)
    expect(reasons).toEqual(['session key "k1" on host h1 is held by two active members'])
  })

  it('does not serve a repaired state it could not save', async () => {
    const bytes = JSON.stringify({
      ...EMPTY,
      revision: 4,
      nextEmployeeNo: 2,
      members: [bot('m1', 1, 'b1', null)]
    })
    writeFileSync(file, bytes)
    await expect(
      service(async () => {
        throw new Error('disk full')
      })
    ).rejects.toThrow('disk full')
    expect(readFileSync(file, 'utf8')).toBe(bytes)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
  })

  it('keeps a file that cannot be repaired, says why, and backs it up before replacing it', async () => {
    const bytes = JSON.stringify({
      ...EMPTY,
      revision: 4,
      nextEmployeeNo: 3,
      members: [
        { ...bot('m1', 1, 'b1', null), presence: 'retired' },
        bot('m2', 2, 'b1', { floor: 1, seat: 2 })
      ]
    })
    writeFileSync(file, bytes)
    const started = await service()
    expect(started.getState()).toEqual(EMPTY)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(readFileSync(file, 'utf8')).toBe(bytes)
    expect(reasons).toEqual(['bot b1 on host h1 has two member records'])

    await started.apply({
      type: 'add-bot',
      requestId: 'q9',
      hostId: 'h1',
      botId: 'b1',
      name: 'Ada'
    })
    expect(readFileSync(`${file}.unreadable-${STAMP}`, 'utf8')).toBe(bytes)
    expect((await service()).getState().revision).toBe(1)
  })

  it('loads a state holding as many accepted requests as the limit allows', async () => {
    const acceptedRequests = Array.from({ length: 256 }, (_unused, index) => ({
      requestId: `q${index}`,
      memberId: null
    }))
    writeFileSync(file, JSON.stringify({ ...EMPTY, revision: 256, acceptedRequests }))
    const state = (await service()).getState()
    expect(state.revision).toBe(256)
    expect(state.acceptedRequests).toHaveLength(256)
    expect(state.acceptedRequests[0]).toEqual({ requestId: 'q0', memberId: null })
    expect(state.acceptedRequests[255]).toEqual({ requestId: 'q255', memberId: null })
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(logged).toEqual([])
  })

  it.each([
    [
      'a state without its accepted requests',
      '{"schemaVersion":1,"revision":0,"nextEmployeeNo":1,"commanderMemberId":null,"commanderChosenByOwner":false,"members":[]}'
    ],
    [
      'the same request accepted twice',
      JSON.stringify({
        ...EMPTY,
        revision: 2,
        acceptedRequests: [
          { requestId: 'q1', memberId: null },
          { requestId: 'q1', memberId: null }
        ]
      })
    ],
    [
      'one accepted request more than the limit',
      JSON.stringify({
        ...EMPTY,
        revision: 257,
        acceptedRequests: Array.from({ length: 257 }, (_unused, index) => ({
          requestId: `q${index}`,
          memberId: null
        }))
      })
    ],
    [
      'an accepted request with an empty id',
      JSON.stringify({
        ...EMPTY,
        revision: 1,
        acceptedRequests: [{ requestId: '', memberId: null }]
      })
    ],
    [
      'an accepted request naming its member by number',
      JSON.stringify({
        ...EMPTY,
        revision: 1,
        acceptedRequests: [{ requestId: 'q1', memberId: 7 }]
      })
    ],
    ['a state without its listing times', JSON.stringify({ ...EMPTY, listingReadAt: undefined })],
    ['a listing time of zero', JSON.stringify({ ...EMPTY, listingReadAt: { h1: 0 } })],
    ['a negative listing time', JSON.stringify({ ...EMPTY, listingReadAt: { h1: -5 } })],
    // What JSON makes of NaN.
    ['a listing time of null', JSON.stringify({ ...EMPTY, listingReadAt: { h1: null } })],
    ['a listing time as text', JSON.stringify({ ...EMPTY, listingReadAt: { h1: '5' } })],
    ['a listing time for no host', JSON.stringify({ ...EMPTY, listingReadAt: { '': 5 } })],
    ['listing times as a list', JSON.stringify({ ...EMPTY, listingReadAt: [5] })],
    ['text that is not JSON', '{"schemaVersion":1,"revis'],
    ['a state missing its members', '{"schemaVersion":1,"revision":4,"nextEmployeeNo":2}'],
    [
      'two members in one seat',
      JSON.stringify({
        ...EMPTY,
        revision: 2,
        nextEmployeeNo: 3,
        members: ['m1', 'm2'].map((memberId, index) => ({
          memberId,
          employeeNo: index + 1,
          source: { kind: 'bot', hostId: 'h1', botId: memberId },
          presence: 'active',
          seat: { floor: 1, seat: 0 },
          lastSeat: null,
          joinedAt: 1,
          lastKnownName: memberId,
          roleOverride: null,
          profile: null
        }))
      })
    ],
    ['a schema version below the first', '{"schemaVersion":0,"revision":0}']
  ])('leaves %s in place and starts empty', async (_name, bytes) => {
    writeFileSync(file, bytes)
    const started = await service()
    expect(started.getState()).toEqual(EMPTY)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(readFileSync(file, 'utf8')).toBe(bytes)
    expect(logged).toHaveLength(1)

    await started.apply({
      type: 'add-bot',
      requestId: 'q5',
      hostId: 'h1',
      botId: 'b1',
      name: 'Ada'
    })
    expect(readFileSync(join(dir, `tower-state.json.unreadable-${STAMP}`), 'utf8')).toBe(bytes)
    expect((await service()).getState().revision).toBe(1)
  })

  it('leaves a file from a newer build untouched and backs it up before writing over it', async () => {
    const bytes = '{"schemaVersion":2,"revision":7,"floors":[{"future":true}]}'
    writeFileSync(file, bytes)
    const started = await service()
    expect(started.getState()).toEqual(EMPTY)
    expect(readFileSync(file, 'utf8')).toBe(bytes)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(logged).toHaveLength(1)
    expect(logged[0]).toContain('schemaVersion 2')

    await started.apply({
      type: 'add-bot',
      requestId: 'q6',
      hostId: 'h1',
      botId: 'b1',
      name: 'Ada'
    })
    expect(readFileSync(join(dir, `tower-state.json.unreadable-${STAMP}`), 'utf8')).toBe(bytes)
    expect(readdirSync(dir).sort()).toEqual([
      'tower-state.json',
      `tower-state.json.unreadable-${STAMP}`
    ])
  })

  it('never replaces an earlier backup made in the same millisecond', async () => {
    writeFileSync(`${file}.unreadable-${STAMP}`, 'first')
    writeFileSync(file, 'second')
    await (await service()).apply(ADD_ADA)
    expect(readFileSync(`${file}.unreadable-${STAMP}`, 'utf8')).toBe('first')
    expect(readFileSync(`${file}.unreadable-${STAMP}-1`, 'utf8')).toBe('second')
  })
})

const ADD_ADA = {
  type: 'add-bot',
  requestId: 'q7',
  hostId: 'h1',
  botId: 'b1',
  name: 'Ada'
} as const

describe('backing up a file the tower could not read', () => {
  it('keeps only the three newest backups, the new one with the replaced bytes', async () => {
    for (const stamp of ['20261201T000000000Z', '20261202T000000000Z', '20261203T000000000Z']) {
      writeFileSync(`${file}.unreadable-${stamp}`, stamp)
    }
    writeFileSync(`${file}.corrupt-20261101T000000000Z`, 'from an older build')
    writeFileSync(file, 'not json')
    await (await service()).apply(ADD_ADA)
    expect(readdirSync(dir).sort()).toEqual([
      'tower-state.json',
      'tower-state.json.corrupt-20261101T000000000Z',
      'tower-state.json.unreadable-20261202T000000000Z',
      'tower-state.json.unreadable-20261203T000000000Z',
      `tower-state.json.unreadable-${STAMP}`
    ])
    expect(readFileSync(`${file}.unreadable-${STAMP}`, 'utf8')).toBe('not json')
    expect(logged).toContain(
      `[tower] kept the tower state it could not read as tower-state.json.unreadable-${STAMP} before replacing it`
    )
  })

  async function withFailing(failures: { copy?: boolean; move?: boolean }) {
    const failing = createTowerStateFile(file, {
      now: () => NOW,
      log: (message) => logged.push(message),
      ...(failures.copy
        ? {
            createBackup: async () => {
              throw Object.assign(new Error('read-only folder'), { code: 'EROFS' })
            }
          }
        : {}),
      ...(failures.move
        ? {
            moveAside: async () => {
              throw Object.assign(new Error('busy'), { code: 'EBUSY' })
            }
          }
        : {})
    })
    return new TowerService(await failing.load(), {
      storage: failing,
      broadcast: () => {},
      log: (message) => logged.push(message)
    })
  }

  it('moves the file aside when it cannot be copied, keeping its bytes', async () => {
    writeFileSync(file, 'not json')
    expect((await (await withFailing({ copy: true })).apply(ADD_ADA)).changed).toBe(true)
    expect(readFileSync(`${file}.unreadable-${STAMP}`, 'utf8')).toBe('not json')
    expect(JSON.parse(readFileSync(file, 'utf8')).revision).toBe(1)
  })

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'moves a file it has no permission to read aside before saving',
    async () => {
      writeFileSync(file, 'secret bytes')
      chmodSync(file, 0)
      expect((await (await service()).apply(ADD_ADA)).changed).toBe(true)
      chmodSync(`${file}.unreadable-${STAMP}`, 0o600)
      expect(readFileSync(`${file}.unreadable-${STAMP}`, 'utf8')).toBe('secret bytes')
      expect(JSON.parse(readFileSync(file, 'utf8')).revision).toBe(1)
    }
  )

  it('still saves the change when the backup can be neither copied nor moved', async () => {
    writeFileSync(file, 'not json')
    const started = await withFailing({ copy: true, move: true })
    expect((await started.apply(ADD_ADA)).changed).toBe(true)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(JSON.parse(readFileSync(file, 'utf8')).revision).toBe(1)
    expect(logged.filter((message) => message.includes('back up'))).toEqual([
      '[tower] could not back up the tower state it could not read; replacing it anyway'
    ])
  })

  it('keeps the new backup when older ones carry stamps after the clock', async () => {
    for (const stamp of ['20300101T000000000Z', '20300102T000000000Z', '20300103T000000000Z']) {
      writeFileSync(`${file}.unreadable-${stamp}`, stamp)
    }
    writeFileSync(file, 'not json')
    await (await service()).apply(ADD_ADA)
    expect(readdirSync(dir).sort()).toEqual([
      'tower-state.json',
      `tower-state.json.unreadable-${STAMP}`,
      'tower-state.json.unreadable-20300102T000000000Z',
      'tower-state.json.unreadable-20300103T000000000Z'
    ])
    expect(readFileSync(`${file}.unreadable-${STAMP}`, 'utf8')).toBe('not json')
  })

  it('leaves a directory named like a backup alone and does not count it', async () => {
    mkdirSync(join(`${file}.unreadable-20261101T000000000Z`, 'inside'), { recursive: true })
    for (const stamp of ['20261201T000000000Z', '20261202T000000000Z', '20261203T000000000Z']) {
      writeFileSync(`${file}.unreadable-${stamp}`, stamp)
    }
    writeFileSync(file, 'not json')
    await (await service()).apply(ADD_ADA)
    expect(readdirSync(dir).sort()).toEqual([
      'tower-state.json',
      'tower-state.json.unreadable-20261101T000000000Z',
      'tower-state.json.unreadable-20261202T000000000Z',
      'tower-state.json.unreadable-20261203T000000000Z',
      `tower-state.json.unreadable-${STAMP}`
    ])
    expect(readdirSync(`${file}.unreadable-20261101T000000000Z`)).toEqual(['inside'])
    expect(logged.filter((message) => /could not (back up|remove)/.test(message))).toEqual([])
  })

  it('backs the same bytes up once, however often the replacement is tried', async () => {
    writeFileSync(file, 'not json')
    let fail = true
    const flaky = await service(async (path, contents) => {
      if (fail) {
        throw new Error('disk full')
      }
      writeFileSync(path, contents)
    })
    await expect(flaky.apply(ADD_ADA)).rejects.toThrow('could not be saved')
    expect(readFileSync(file, 'utf8')).toBe('not json')
    fail = false
    await flaky.apply(ADD_ADA)
    // A restart on the same bytes, as if the save above had never happened.
    writeFileSync(file, 'not json')
    await (await service()).apply({ ...ADD_ADA, requestId: 'q8' })
    expect(readdirSync(dir).sort()).toEqual([
      'tower-state.json',
      `tower-state.json.unreadable-${STAMP}`
    ])
  })
})
