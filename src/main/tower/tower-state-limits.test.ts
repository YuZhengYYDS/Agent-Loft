import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { TowerIntent, TowerState } from '../../shared/tower/tower-state-contract'
import { TowerService } from './tower-service'
import { createTowerStateFile } from './tower-state-file'

// 2026-12-22T08:09:10.123Z
const NOW = 1797926950123
const STAMP = '20261222T080910123Z'

let dir: string
let file: string
let logged: string[]
let ids: string[]

/** A new service over the same file, as after an app restart. */
async function start(): Promise<TowerService> {
  const storage = createTowerStateFile(file, {
    now: () => NOW,
    log: (message) => logged.push(message)
  })
  return new TowerService(await storage.load(), {
    storage,
    broadcast: () => {},
    now: () => 1000,
    newId: () => ids.shift() ?? 'no-id-left',
    log: (message) => logged.push(message)
  })
}

function keysOf(state: TowerState, memberId: string): readonly string[] {
  const member = state.members.find((m) => m.memberId === memberId)
  return member?.source.kind === 'session' ? member.source.sessionKeys : ['not a session member']
}

function addSession(requestId: string, key: string): TowerIntent {
  return {
    type: 'add-session',
    requestId,
    source: { kind: 'session', hostId: 'h1', worktreeId: 'w1', agent: 'codex', sessionKeys: [key] },
    profile: { name: key, avatar: null, avatarColor: null, avatarOutfit: null },
    role: null
  }
}

function bind(requestId: string, sessionKey: string): TowerIntent {
  return { type: 'bind-session', requestId, memberId: 'm1', sessionKey }
}

function storedSessionMember(keyCount: number) {
  return {
    memberId: 'm1',
    employeeNo: 1,
    source: {
      kind: 'session',
      hostId: 'h1',
      worktreeId: 'w1',
      agent: 'codex',
      sessionKeys: Array.from({ length: keyCount }, (_unused, index) => `k${index}`)
    },
    presence: 'active',
    seat: { floor: 1, seat: 0 },
    lastSeat: null,
    joinedAt: 1,
    lastKnownName: 'Solo',
    roleOverride: null,
    profile: { name: 'Solo', avatar: null, avatarColor: null, avatarOutfit: null }
  }
}

function storedState(keyCount: number): string {
  return JSON.stringify({
    schemaVersion: 1,
    revision: 1,
    nextEmployeeNo: 2,
    commanderMemberId: null,
    commanderSince: null,
    commanderChosenByOwner: false,
    members: [storedSessionMember(keyCount)],
    acceptedRequests: [],
    listingReadAt: {}
  })
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tower-limits-'))
  file = join(dir, 'tower-state.json')
  logged = []
  ids = ['m1', 'm2', 'm3']
})

afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

describe('session keys of one member', () => {
  it('takes the 32nd key, refuses the 33rd with no side effect, and takes it once a key is released', async () => {
    let service = await start()
    await service.apply(addSession('add-1', 'k1'))
    await service.apply(addSession('add-2', 'x1'))
    await service.apply({ type: 'remove', requestId: 'rm-2', memberId: 'm2' })
    for (let n = 2; n <= 31; n++) {
      await service.apply(bind(`b${n}`, `k${n}`))
    }
    service = await start()
    expect(keysOf(service.getState(), 'm1')).toHaveLength(31)
    expect(service.getState().revision).toBe(33)

    const thirtySecond = await service.apply(bind('b32', 'k32'))
    expect(thirtySecond.error).toBeNull()
    service = await start()
    expect(keysOf(service.getState(), 'm1')).toHaveLength(32)
    expect(service.getState().revision).toBe(34)

    // x1 is still on the removed m2: a bind that went through would take it away.
    const full = service.getState()
    const bytes = readFileSync(file, 'utf8')
    const refused = await service.apply(bind('b33', 'x1'))
    expect(refused).toEqual({
      state: full,
      changed: false,
      memberId: null,
      addedFloor: false,
      error: 'invalid'
    })
    expect(service.getState()).toBe(full)
    expect(readFileSync(file, 'utf8')).toBe(bytes)
    expect(keysOf(full, 'm2')).toEqual(['x1'])
    expect(full.acceptedRequests.some((request) => request.requestId === 'b33')).toBe(false)

    // The request that bound k5 again: nothing at all changes.
    const repeated = await service.apply(bind('b5', 'k5'))
    expect(repeated.changed).toBe(false)
    expect(service.getState()).toBe(full)

    // A new request for a key already held: the keys stay as they are; the reducer records the request.
    const held = await service.apply(bind('again-5', 'k5'))
    expect(held.error).toBeNull()
    expect(keysOf(service.getState(), 'm1')).toHaveLength(32)
    expect(service.getState().revision).toBe(35)

    await service.apply({
      type: 'unbind-session',
      requestId: 'u5',
      memberId: 'm1',
      sessionKey: 'k5'
    })
    expect(keysOf(service.getState(), 'm1')).toHaveLength(31)

    // The refused request id works now that there is room.
    const retried = await service.apply(bind('b33', 'x1'))
    expect(retried.error).toBeNull()
    expect(retried.changed).toBe(true)
    const final = service.getState()
    expect(keysOf(final, 'm1')).toHaveLength(32)
    expect(keysOf(final, 'm1').at(-1)).toBe('x1')
    expect(keysOf(final, 'm1')).not.toContain('k5')
    expect(keysOf(final, 'm2')).toEqual([])
    expect(final.revision).toBe(37)

    expect((await start()).getState()).toEqual(final)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(logged).toEqual([])
  })

  it('keeps a member that already holds more keys as written: no new key, any release', async () => {
    const bytes = storedState(40)
    writeFileSync(file, bytes)
    let service = await start()
    expect(keysOf(service.getState(), 'm1')).toHaveLength(40)
    expect(readFileSync(file, 'utf8')).toBe(bytes)

    await service.apply({ type: 'set-role', requestId: 'role', memberId: 'm1', role: 'Reviewer' })
    service = await start()
    expect(service.getState().revision).toBe(2)
    expect(keysOf(service.getState(), 'm1')).toHaveLength(40)
    expect(keysOf(service.getState(), 'm1')[39]).toBe('k39')

    expect((await service.apply(bind('new', 'fresh'))).error).toBe('invalid')
    expect(service.getState().revision).toBe(2)

    const released = await service.apply({
      type: 'unbind-session',
      requestId: 'u0',
      memberId: 'm1',
      sessionKey: 'k0'
    })
    expect(released.error).toBeNull()
    expect((await service.apply(bind('new', 'fresh'))).error).toBe('invalid')
    service = await start()
    expect(service.getState().revision).toBe(3)
    expect(keysOf(service.getState(), 'm1')).toHaveLength(39)
    expect(keysOf(service.getState(), 'm1')[0]).toBe('k1')
    expect(readdirSync(dir)).toEqual(['tower-state.json'])
    expect(logged).toEqual([])
  })

  it('reads a member with 1000 keys as written', async () => {
    const bytes = storedState(1000)
    writeFileSync(file, bytes)
    const state = (await start()).getState()
    expect(keysOf(state, 'm1')).toHaveLength(1000)
    expect(keysOf(state, 'm1')[999]).toBe('k999')
    expect(state.revision).toBe(1)
    expect(readFileSync(file, 'utf8')).toBe(bytes)
    expect(logged).toEqual([])
  })

  it('moves a file with 1001 keys on one member aside', async () => {
    const bytes = storedState(1001)
    writeFileSync(file, bytes)
    const state = (await start()).getState()
    expect(state.members).toEqual([])
    expect(state.revision).toBe(0)
    expect(readdirSync(dir)).toEqual([`tower-state.json.corrupt-${STAMP}`])
    expect(readFileSync(`${file}.corrupt-${STAMP}`, 'utf8')).toBe(bytes)
  })
})

describe('other limits on the write side', () => {
  it('takes a name of 1024 characters and refuses 1025, leaving the file alone', async () => {
    let service = await start()
    const longest = 'n'.repeat(1024)
    const taken = await service.apply({
      type: 'add-bot',
      requestId: 'q1',
      hostId: 'h1',
      botId: 'b1',
      name: longest
    })
    expect(taken.error).toBeNull()
    const bytes = readFileSync(file, 'utf8')

    const refused = await service.apply({
      type: 'add-bot',
      requestId: 'q2',
      hostId: 'h1',
      botId: 'b2',
      name: `${longest}n`
    })
    expect(refused.error).toBe('invalid')
    expect(refused.changed).toBe(false)
    expect(readFileSync(file, 'utf8')).toBe(bytes)

    service = await start()
    expect(service.getState().revision).toBe(1)
    expect(service.getState().members[0].lastKnownName).toBe(longest)
  })

  it('refuses a listing of 10001 bots', async () => {
    const service = await start()
    const result = await service.apply({
      type: 'sync-bots',
      listing: {
        hostId: 'h1',
        complete: true,
        readAt: 5,
        bots: Array.from({ length: 10_001 }, (_unused, index) => ({
          botId: `b${index}`,
          name: 'Bot',
          createdAt: index
        }))
      }
    })
    expect(result.error).toBe('invalid')
    expect(service.getState().members).toEqual([])
    expect(readdirSync(dir)).toEqual([])
  })
})

describe('last guard before a write', () => {
  it('refuses to save a state the reader would not give back, keeping the old file and state', async () => {
    // An empty member id can only come from a broken id source; the reducer does not check it.
    ids = ['m1', '']
    const service = await start()
    await service.apply({
      type: 'add-bot',
      requestId: 'q1',
      hostId: 'h1',
      botId: 'b1',
      name: 'Ada'
    })
    const before = service.getState()
    const bytes = readFileSync(file, 'utf8')

    await expect(
      service.apply({ type: 'add-bot', requestId: 'q2', hostId: 'h1', botId: 'b2', name: 'Bo' })
    ).rejects.toThrow('The tower state could not be saved')
    expect(service.getState()).toBe(before)
    expect(readFileSync(file, 'utf8')).toBe(bytes)
    expect(readdirSync(dir)).toEqual(['tower-state.json'])

    ids = ['m2']
    const next = await service.apply({
      type: 'add-bot',
      requestId: 'q3',
      hostId: 'h1',
      botId: 'b3',
      name: 'Cy'
    })
    expect(next.memberId).toBe('m2')
    expect((await start()).getState().revision).toBe(2)
  })
})
