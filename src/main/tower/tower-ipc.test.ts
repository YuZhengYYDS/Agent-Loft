import type { IpcMainInvokeEvent } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import type { TowerIntent } from '../../shared/tower/tower-state-contract'
import type { IpcHandleListener } from '../ipc/lazy-ipc-handle-group'
import { registerTowerHandlers } from './tower-ipc'

vi.mock('electron', () => ({ ipcMain: {} }))

function harness() {
  const handlers = new Map<string, IpcHandleListener>()
  const applied: TowerIntent[] = []
  registerTowerHandlers(
    async () => ({
      getState: () => {
        throw new Error('not read here')
      },
      apply: async (intent) => {
        applied.push(intent)
        throw new Error('reached the service')
      }
    }),
    { handle: (channel, listener) => handlers.set(channel, listener) }
  )
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the handler never reads the event.
  const event = {} as IpcMainInvokeEvent
  const apply = async (raw: unknown): Promise<unknown> => handlers.get('tower:apply')?.(event, raw)
  return { apply, applied }
}

const session = {
  kind: 'session',
  hostId: 'h1',
  worktreeId: 'w1',
  agent: 'codex',
  sessionKeys: ['k1']
}
const profile = { name: 'Solo', avatar: null, avatarColor: null, avatarOutfit: null }

describe('tower:apply', () => {
  it.each([
    ['nothing', undefined],
    ['a string', 'remove'],
    ['an unknown type', { type: 'delete-bot', botId: 'b1' }],
    ['no type', { memberId: 'm1' }],
    ['an empty member id', { type: 'remove', requestId: 'q1', memberId: '' }],
    ['a numeric member id', { type: 'remove', requestId: 'q1', memberId: 7 }],
    ['an empty bot id', { type: 'add-bot', requestId: 'q1', hostId: 'h1', botId: '', name: 'Ada' }],
    [
      'an empty host id',
      { type: 'add-bot', requestId: 'q1', hostId: '', botId: 'b1', name: 'Ada' }
    ],
    ['a missing name', { type: 'add-bot', requestId: 'q1', hostId: 'h1', botId: 'b1' }],
    [
      'floor 0',
      { type: 'move-seat', requestId: 'q1', memberId: 'm1', seat: { floor: 0, seat: 0 } }
    ],
    [
      'floor 1.5',
      { type: 'move-seat', requestId: 'q1', memberId: 'm1', seat: { floor: 1.5, seat: 0 } }
    ],
    ['seat 5', { type: 'move-seat', requestId: 'q1', memberId: 'm1', seat: { floor: 1, seat: 5 } }],
    [
      'seat -1',
      { type: 'move-seat', requestId: 'q1', memberId: 'm1', seat: { floor: 1, seat: -1 } }
    ],
    [
      'a seat as text',
      { type: 'move-seat', requestId: 'q1', memberId: 'm1', seat: { floor: 1, seat: '2' } }
    ],
    [
      'a bad optional seat',
      {
        type: 'add-bot',
        requestId: 'q1',
        hostId: 'h1',
        botId: 'b1',
        name: 'Ada',
        seat: { floor: 1, seat: 9 }
      }
    ],
    ['an undefined commander', { type: 'set-commander', requestId: 'q1' }],
    [
      'a listing without complete',
      { type: 'sync-bots', listing: { hostId: 'h1', readAt: 5, bots: [] } }
    ],
    [
      'a listed bot without an id',
      {
        type: 'sync-bots',
        listing: {
          hostId: 'h1',
          complete: true,
          readAt: 5,
          bots: [{ botId: '', name: 'A', createdAt: 1 }]
        }
      }
    ],
    [
      'a session source of the wrong kind',
      {
        type: 'add-session',
        requestId: 'r1',
        source: { ...session, kind: 'bot' },
        profile,
        role: null
      }
    ],
    [
      'an empty request id',
      { type: 'add-session', requestId: '', source: session, profile, role: null }
    ],
    [
      'an empty session key',
      { type: 'bind-session', requestId: 'q1', memberId: 'm1', sessionKey: '' }
    ],
    [
      'a profile avatar as a number',
      { type: 'set-profile', requestId: 'q1', memberId: 'm1', profile: { avatar: 3 } }
    ]
  ])('rejects %s before the service', async (_name, raw) => {
    const { apply, applied } = harness()
    await expect(apply(raw)).rejects.toThrow('Invalid tower intent')
    expect(applied).toEqual([])
  })

  it.each([
    ['add-bot', { type: 'add-bot', hostId: 'h1', botId: 'b1', name: 'Ada' }],
    ['add-session', { type: 'add-session', source: session, profile, role: null }],
    ['remove', { type: 'remove', memberId: 'm1' }],
    ['set-commander', { type: 'set-commander', memberId: null }],
    ['set-role', { type: 'set-role', memberId: 'm1', role: null }],
    ['set-profile', { type: 'set-profile', memberId: 'm1', profile: { name: 'New' } }],
    ['move-seat', { type: 'move-seat', memberId: 'm1', seat: { floor: 1, seat: 0 } }],
    ['bind-session', { type: 'bind-session', memberId: 'm1', sessionKey: 'k1' }],
    ['unbind-session', { type: 'unbind-session', memberId: 'm1', sessionKey: 'k1' }]
  ])('rejects %s with a missing, empty or numeric request id', async (_type, body) => {
    const { apply, applied } = harness()
    await expect(apply(body)).rejects.toThrow('Invalid tower intent: requestId')
    await expect(apply({ ...body, requestId: '' })).rejects.toThrow(
      'Invalid tower intent: requestId'
    )
    await expect(apply({ ...body, requestId: 7 })).rejects.toThrow(
      'Invalid tower intent: requestId'
    )
    await expect(apply({ ...body, requestId: 'q1' })).rejects.toThrow('reached the service')
    expect(applied).toEqual([{ ...body, requestId: 'q1' }])
  })

  it.each([
    ['requestId', { type: 'remove', requestId: ' \t', memberId: 'm1' }, 'requestId'],
    ['memberId', { type: 'remove', requestId: 'q1', memberId: '  ' }, 'memberId'],
    [
      'memberId of a commander',
      { type: 'set-commander', requestId: 'q1', memberId: '\n' },
      'memberId'
    ],
    [
      'sessionKey to bind',
      { type: 'bind-session', requestId: 'q1', memberId: 'm1', sessionKey: '   ' },
      'sessionKey'
    ],
    [
      'sessionKey to unbind',
      { type: 'unbind-session', requestId: 'q1', memberId: 'm1', sessionKey: '\t' },
      'sessionKey'
    ],
    [
      'hostId',
      { type: 'add-bot', requestId: 'q1', hostId: ' ', botId: 'b1', name: 'Ada' },
      'hostId'
    ],
    [
      'botId',
      { type: 'add-bot', requestId: 'q1', hostId: 'h1', botId: '  ', name: 'Ada' },
      'botId'
    ],
    [
      'session key of a new session member',
      {
        type: 'add-session',
        requestId: 'q1',
        source: { ...session, sessionKeys: ['k1', '  '] },
        profile,
        role: null
      },
      'source.sessionKeys.1'
    ],
    [
      'listing hostId',
      { type: 'sync-bots', listing: { hostId: '  ', complete: true, readAt: 5, bots: [] } },
      'listing.hostId'
    ]
  ])('rejects a blank %s before the service', async (_name, raw, field) => {
    const { apply, applied } = harness()
    await expect(apply(raw)).rejects.toThrow(`Invalid tower intent: ${field}: must not be blank`)
    expect(applied).toEqual([])
  })

  it.each([
    ['missing', undefined],
    ['NaN', Number.NaN],
    ['infinite', Number.POSITIVE_INFINITY],
    ['zero', 0],
    ['negative', -5],
    ['text', '5'],
    ['null', null]
  ])('rejects a listing whose readAt is %s before the service', async (_name, readAt) => {
    const { apply, applied } = harness()
    await expect(
      apply({ type: 'sync-bots', listing: { hostId: 'h1', complete: true, readAt, bots: [] } })
    ).rejects.toThrow('Invalid tower intent: listing.readAt')
    expect(applied).toEqual([])
  })

  it('rejects a listing with one blank bot id among valid ones before the service', async () => {
    const { apply, applied } = harness()
    await expect(
      apply({
        type: 'sync-bots',
        listing: {
          hostId: 'h1',
          complete: true,
          readAt: 5,
          bots: [
            { botId: 'b1', name: 'A', createdAt: 1 },
            { botId: ' \t', name: 'B', createdAt: 2 },
            { botId: 'b3', name: 'C', createdAt: 3 }
          ]
        }
      })
    ).rejects.toThrow('Invalid tower intent: listing.bots.1.botId: must not be blank')
    expect(applied).toEqual([])
  })

  it('drops a repeated session key from a new session member', async () => {
    const { apply, applied } = harness()
    await expect(
      apply({
        type: 'add-session',
        requestId: 'q1',
        source: { ...session, sessionKeys: ['k1', 'k2', 'k1'] },
        profile,
        role: null
      })
    ).rejects.toThrow('reached the service')
    expect(applied).toEqual([
      {
        type: 'add-session',
        requestId: 'q1',
        source: { ...session, sessionKeys: ['k1', 'k2'] },
        profile,
        role: null
      }
    ])
  })

  it('rejects a new session member without any session key', async () => {
    const { apply, applied } = harness()
    await expect(
      apply({
        type: 'add-session',
        requestId: 'q1',
        source: { ...session, sessionKeys: [] },
        profile,
        role: null
      })
    ).rejects.toThrow('Invalid tower intent: source.sessionKeys')
    expect(applied).toEqual([])
  })

  it('passes ids on exactly as sent, spaces around them included', async () => {
    const { apply, applied } = harness()
    const intent = { type: 'bind-session', requestId: ' q1 ', memberId: 'm 1', sessionKey: ' k1' }
    await expect(apply(intent)).rejects.toThrow('reached the service')
    expect(applied).toEqual([intent])
  })

  it('names the bad field', async () => {
    const { apply } = harness()
    await expect(
      apply({ type: 'move-seat', requestId: 'q1', memberId: 'm1', seat: { floor: 0, seat: 0 } })
    ).rejects.toThrow('Invalid tower intent: seat.floor')
  })

  it('passes a valid intent on without fields the contract does not have', async () => {
    const { apply, applied } = harness()
    await expect(
      apply({
        type: 'add-bot',
        requestId: 'q1',
        hostId: 'h1',
        botId: 'b1',
        name: 'Ada',
        seat: { floor: 2, seat: 4, extra: 1 },
        employeeNo: 99
      })
    ).rejects.toThrow('reached the service')
    expect(applied).toEqual([
      {
        type: 'add-bot',
        requestId: 'q1',
        hostId: 'h1',
        botId: 'b1',
        name: 'Ada',
        seat: { floor: 2, seat: 4 }
      }
    ])
  })

  it.each<TowerIntent>([
    { type: 'sync-bots', listing: { hostId: 'h1', complete: false, readAt: 5, bots: [] } },
    { type: 'set-commander', requestId: 'q1', memberId: null },
    { type: 'set-role', requestId: 'q1', memberId: 'm1', role: null },
    { type: 'set-profile', requestId: 'q1', memberId: 'm1', profile: { name: 'New' } },
    { type: 'unbind-session', requestId: 'q1', memberId: 'm1', sessionKey: 'k1' }
  ])('accepts $type', async (intent) => {
    const { apply, applied } = harness()
    await expect(apply(intent)).rejects.toThrow('reached the service')
    expect(applied).toEqual([intent])
  })
})
