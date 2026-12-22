import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type {
  TowerIntent,
  TowerIntentError,
  TowerIntentResult
} from '../../../../../shared/tower/tower-state-contract'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import { createTowerActions } from './tower-actions'
import { isTowerState } from './tower-intent-result'
import { removeFromOffice } from './tower-remove-from-office'

function result(over: Partial<TowerIntentResult>): TowerIntentResult {
  return {
    state: emptyTowerState(),
    changed: true,
    memberId: 'm1',
    addedFloor: false,
    error: null,
    ...over
  }
}

/** Any bridge member but `apply` fails the test by throwing. */
function recordingBridge(answer: () => Promise<TowerIntentResult>): {
  bridge: TowerBridge
  sent: TowerIntent[]
} {
  const sent: TowerIntent[] = []
  const bridge: TowerBridge = {
    apply: (intent) => {
      sent.push(intent)
      return answer()
    },
    getState: () => Promise.reject(new Error('getState must not be called')),
    onChanged: () => {
      throw new Error('onChanged must not be called')
    },
    onCollabEvent: () => {
      throw new Error('onCollabEvent must not be called')
    }
  }
  return { bridge, sent }
}

describe('removeFromOffice', () => {
  it('sends one remove intent and nothing else', async () => {
    const { bridge, sent } = recordingBridge(() => Promise.resolve(result({})))
    await expect(removeFromOffice(bridge, 'm1', 'req-9')).resolves.toEqual({
      ok: true,
      memberId: 'm1'
    })
    expect(sent).toEqual([{ type: 'remove', requestId: 'req-9', memberId: 'm1' }])
  })

  it('reports unavailable without a bridge and failed when the call throws', async () => {
    await expect(removeFromOffice(null, 'm1', 'req-9')).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
      message: null
    })
    const { bridge } = recordingBridge(() => Promise.reject(new Error('boom')))
    await expect(removeFromOffice(bridge, 'm1', 'req-9')).resolves.toEqual({
      ok: false,
      reason: 'failed',
      message: null
    })
  })

  // The remove path must never reach code that deletes a bot, closes a session or stops a process.
  it('imports nothing at runtime but its own result mapper and the state constants', () => {
    const runtimeImports = (file: string): string[] =>
      [
        ...readFileSync(`${import.meta.dirname}/${file}`, 'utf8').matchAll(
          /^import (?!type )[\s\S]*?from '([^']+)'/gm
        )
      ]
        .map((match) => match[1])
        .sort()
    expect(runtimeImports('tower-remove-from-office.ts')).toEqual(['./tower-intent-result'])
    expect(runtimeImports('tower-intent-result.ts')).toEqual([
      '../../../../../shared/tower/tower-state-contract'
    ])
  })
})

describe('createTowerActions', () => {
  const base = {
    openSession: () => false,
    openHome: () => false,
    botName: (ref: { botId: string }) => (ref.botId === 'b1' ? 'Ada' : null),
    sessionCandidate: () => null,
    sessionPlaces: () => undefined,
    newId: () => 'req-1',
    retry: () => {}
  }

  // message is user text or null; a reducer code or exception text must never reach the screen.
  it.each<[TowerIntentError, string]>([
    ['unknown-member', 'gone'],
    ['seat-taken', 'seat-taken'],
    ['no-such-seat', 'failed'],
    ['invalid', 'failed']
  ])('maps the intent error %s to %s with no message', async (error, reason) => {
    const { bridge } = recordingBridge(() => Promise.resolve(result({ error, changed: false })))
    const actions = createTowerActions({ ...base, bridge: () => bridge })
    await expect(actions.setRole('m1', 'Lead')).resolves.toEqual({
      ok: false,
      reason,
      message: null
    })
  })

  it('reports a thrown apply as failed with no message', async () => {
    const { bridge } = recordingBridge(() =>
      Promise.reject(new Error("Error invoking remote method 'tower:apply': boom"))
    )
    const actions = createTowerActions({ ...base, bridge: () => bridge })
    await expect(actions.setRole('m1', 'Lead')).resolves.toEqual({
      ok: false,
      reason: 'failed',
      message: null
    })
  })

  it('adds a listed bot by its current name and refuses one that is gone', async () => {
    const { bridge, sent } = recordingBridge(() => Promise.resolve(result({})))
    const actions = createTowerActions({ ...base, bridge: () => bridge })
    await actions.addBot({ hostId: 'local', botId: 'b1' }, { floor: 1, seat: 2 })
    expect(sent).toEqual([
      {
        type: 'add-bot',
        requestId: 'req-1',
        hostId: 'local',
        botId: 'b1',
        name: 'Ada',
        seat: { floor: 1, seat: 2 }
      }
    ])
    await expect(actions.addBot({ hostId: 'local', botId: 'zz' })).resolves.toMatchObject({
      ok: false,
      reason: 'gone'
    })
    expect(sent).toHaveLength(1)
  })

  it('sends overlapping calls A, B, A in order with three request ids, and the last A wins', async () => {
    let state = emptyTowerState()
    const env = {
      now: 1,
      newId: (() => {
        let k = 0
        return () => `m${++k}`
      })()
    }
    for (const botId of ['a', 'b']) {
      state = applyTowerIntent(
        state,
        { type: 'add-bot', requestId: `seed-${botId}`, hostId: 'local', botId, name: botId },
        env
      ).state
    }
    const [m1, m2] = state.members.map((m) => m.memberId)
    const sent: TowerIntent[] = []
    const settle: (() => void)[] = []
    const bridge: TowerBridge = {
      apply: (intent) => {
        // The main process takes each intent as it arrives; only the replies wait.
        const out = applyTowerIntent(state, intent, env)
        state = out.state
        sent.push(intent)
        return new Promise((resolve) => settle.push(() => resolve(out)))
      },
      getState: () => Promise.reject(new Error('unused')),
      onChanged: () => () => {},
      onCollabEvent: () => () => {}
    }
    let n = 0
    const actions = createTowerActions({ ...base, bridge: () => bridge, newId: () => `id-${++n}` })
    const calls = [actions.setCommander(m1), actions.setCommander(m2), actions.setCommander(m1)]
    expect(
      sent.map((i) => (i.type === 'set-commander' ? [i.requestId, i.memberId] : null))
    ).toEqual([
      ['id-1', m1],
      ['id-2', m2],
      ['id-3', m1]
    ])
    settle.forEach((release) => release())
    await Promise.all(calls)
    expect(state.commanderMemberId).toBe(m1)
  })

  it('reports unavailable when there is no bridge', async () => {
    const actions = createTowerActions({ ...base, bridge: () => null })
    await expect(actions.setCommander(null)).resolves.toMatchObject({
      ok: false,
      reason: 'unavailable'
    })
  })

  it('reports unavailable when the web fallback bridge answers undefined', async () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: models the web fallback proxy, which resolves every call to undefined.
    const bridge = { apply: () => Promise.resolve(undefined) } as unknown as TowerBridge
    const actions = createTowerActions({ ...base, bridge: () => bridge })
    await expect(actions.setRole('m1', null)).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
      message: null
    })
    await expect(removeFromOffice(bridge, 'm1', 'req-9')).resolves.toMatchObject({
      reason: 'unavailable'
    })
  })

  it('accepts only a real tower state as state', () => {
    expect(isTowerState(emptyTowerState())).toBe(true)
    expect(isTowerState(undefined)).toBe(false)
    expect(isTowerState({})).toBe(false)
    expect(isTowerState({ ...emptyTowerState(), schemaVersion: 0 })).toBe(false)
  })
})
