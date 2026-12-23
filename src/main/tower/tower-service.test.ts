import { describe, expect, it } from 'vitest'
import type { TowerCollabEvent } from '../../shared/tower/tower-collab-contract'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import type { TowerIntent, TowerState } from '../../shared/tower/tower-state-contract'
import { TowerService } from './tower-service'

function addBot(n: number): TowerIntent {
  return { type: 'add-bot', requestId: `r${n}`, hostId: 'h1', botId: `b${n}`, name: `Bot ${n}` }
}

function harness(save?: (state: TowerState, call: number) => void | Promise<void>) {
  const log: string[] = []
  const sent: { channel: string; payload: unknown }[] = []
  const errors: string[] = []
  const revisions: number[] = []
  let ids = 0
  let saves = 0
  const service = new TowerService(emptyTowerState(), {
    storage: {
      save: async (state) => {
        saves += 1
        log.push(`save-start:${state.revision}`)
        await save?.(state, saves)
        log.push(`save-end:${state.revision}`)
      }
    },
    broadcast: (channel: string, payload: TowerState | TowerCollabEvent) => {
      sent.push({ channel, payload })
      if ('revision' in payload) {
        log.push(`send:${payload.revision}`)
        revisions.push(payload.revision)
      }
    },
    now: () => 1000,
    newId: () => `m${++ids}`,
    log: (message) => errors.push(message)
  })
  return { service, log, sent, errors, revisions }
}

/** Takes `turns` turns of the microtask queue, so a save's length is the test's to set and no clock runs. */
async function takeTurns(turns: number): Promise<void> {
  for (let turn = 0; turn < turns; turn++) {
    await Promise.resolve()
  }
}

describe('TowerService', () => {
  it('applies intents fired together one at a time, and a repeated intent once', async () => {
    // Later saves finish sooner, so any overlap would reorder them.
    const { service, log, revisions } = harness((_state, call) => takeTurns(13 - call))
    const intents = [addBot(1), addBot(1), ...[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(addBot)]
    const results = await Promise.all(
      [...intents, addBot(1)].map((intent) => service.apply(intent))
    )

    const state = service.getState()
    expect(state.revision).toBe(12)
    expect(state.nextEmployeeNo).toBe(13)
    expect(state.members.map((m) => m.employeeNo)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(state.members.map((m) => `${m.seat?.floor}:${m.seat?.seat}`)).toEqual([
      '1:0',
      '1:2',
      '1:3',
      '1:4',
      '1:1',
      '2:0',
      '2:2',
      '2:3',
      '2:4',
      '2:1',
      '3:0',
      '3:2'
    ])
    expect(
      state.members.filter((m) => m.source.kind === 'bot' && m.source.botId === 'b1')
    ).toHaveLength(1)
    expect(results.map((r) => r.changed)).toEqual([
      true,
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      false
    ])
    expect([results[0].memberId, results[1].memberId, results[13].memberId]).toEqual([
      'm1',
      'm1',
      'm1'
    ])
    expect(log.slice(0, 6)).toEqual([
      'save-start:1',
      'save-end:1',
      'send:1',
      'save-start:2',
      'save-end:2',
      'send:2'
    ])
    expect(log).toHaveLength(36)
    expect(revisions).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  })

  it('keeps the state, tells no window and rejects when the save fails, then works again', async () => {
    const { service, sent, errors } = harness((_state, call) => {
      if (call === 2) {
        throw new Error('disk full')
      }
    })
    await service.apply(addBot(1))
    const before = service.getState()

    await expect(service.apply(addBot(2))).rejects.toThrow('The tower state could not be saved')
    expect(service.getState()).toBe(before)
    expect(sent).toHaveLength(1)
    expect(errors).toEqual(['[tower] could not save the tower state; the change was dropped'])

    const retried = await service.apply(addBot(2))
    expect(retried.changed).toBe(true)
    expect(service.getState().revision).toBe(2)
    expect(service.getState().members[1].employeeNo).toBe(2)
    expect(service.getState().members[1].seat).toEqual({ floor: 1, seat: 2 })
    expect(sent).toHaveLength(2)
  })

  it('neither saves nor broadcasts an intent that changes nothing', async () => {
    const { service, log } = harness()
    const result = await service.apply({ type: 'remove', requestId: 'r1', memberId: 'nobody' })
    expect(result.changed).toBe(false)
    expect(result.error).toBe('unknown-member')
    expect(service.getState().revision).toBe(0)
    expect(log).toEqual([])
  })

  it('sends a collab event once and stops everything after dispose', async () => {
    const { service, sent } = harness()
    const event: TowerCollabEvent = {
      id: 'e1',
      kind: 'dispatch',
      at: 5,
      fromMemberId: 'm1',
      toMemberId: null,
      title: 'Ship it',
      evidence: 'orchestration-message'
    }
    service.publishCollabEvent(event)
    expect(sent).toEqual([{ channel: 'tower:collab-event', payload: event }])

    service.dispose()
    service.publishCollabEvent(event)
    await expect(service.apply(addBot(1))).rejects.toThrow('The tower is closed')
    expect(sent).toHaveLength(1)
    expect(service.getState().revision).toBe(0)
  })
})
