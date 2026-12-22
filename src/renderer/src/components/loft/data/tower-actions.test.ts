import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type {
  TowerIntent,
  TowerIntentError,
  TowerIntentResult
} from '../../../../../shared/tower/tower-state-contract'
import { emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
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
      message: 'boom'
    })
  })

  // The remove path must never reach code that deletes a bot, closes a session or stops a process.
  it('imports nothing at runtime but its own result mapper and the state constants', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url))
    const runtimeImports = (file: string): string[] =>
      [
        ...readFileSync(`${dir}${file}`, 'utf8').matchAll(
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
    newId: () => 'req-1'
  }

  it.each<[TowerIntentError, string]>([
    ['unknown-member', 'gone'],
    ['seat-taken', 'seat-taken'],
    ['no-such-seat', 'failed'],
    ['invalid', 'failed']
  ])('maps the intent error %s to %s', async (error, reason) => {
    const { bridge } = recordingBridge(() => Promise.resolve(result({ error, changed: false })))
    const actions = createTowerActions({ ...base, bridge: () => bridge })
    await expect(actions.setRole('m1', 'Lead')).resolves.toEqual({
      ok: false,
      reason,
      message: error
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

  it('gives each action its own request id and shares one id between repeats of the same click', async () => {
    const released: (() => void)[] = []
    const sent: TowerIntent[] = []
    const bridge: TowerBridge = {
      apply: (intent) => {
        sent.push(intent)
        return new Promise((resolve) => {
          released.push(() => resolve(result({})))
        })
      },
      getState: () => Promise.reject(new Error('unused')),
      onChanged: () => () => {},
      onCollabEvent: () => () => {}
    }
    let n = 0
    const actions = createTowerActions({ ...base, bridge: () => bridge, newId: () => `id-${++n}` })
    const first = actions.setRole('m1', 'Lead')
    const again = actions.setRole('m1', 'Lead')
    const other = actions.setRole('m2', 'Lead')
    expect(sent.map((i) => ('requestId' in i ? i.requestId : null))).toEqual(['id-1', 'id-2'])
    expect(again).toBe(first)
    released.forEach((release) => release())
    await first
    const third = actions.setRole('m1', 'Lead')
    released.forEach((release) => release())
    await third
    expect(sent.map((i) => ('requestId' in i ? i.requestId : null))).toEqual([
      'id-1',
      'id-2',
      'id-3'
    ])
    await other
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
