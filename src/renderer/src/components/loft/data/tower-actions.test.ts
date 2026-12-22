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
    await expect(removeFromOffice(bridge, 'm1')).resolves.toEqual({ ok: true, memberId: 'm1' })
    expect(sent).toEqual([{ type: 'remove', memberId: 'm1' }])
  })

  it('reports unavailable without a bridge and failed when the call throws', async () => {
    await expect(removeFromOffice(null, 'm1')).resolves.toEqual({
      ok: false,
      reason: 'unavailable',
      message: null
    })
    const { bridge } = recordingBridge(() => Promise.reject(new Error('boom')))
    await expect(removeFromOffice(bridge, 'm1')).resolves.toEqual({
      ok: false,
      reason: 'failed',
      message: 'boom'
    })
  })

  // The remove path must never reach code that deletes a bot, closes a session or stops a process.
  it('imports nothing at runtime but its own result mapper', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url))
    const runtimeImports = (file: string): string[] =>
      [
        ...readFileSync(`${dir}${file}`, 'utf8').matchAll(
          /^import (?!type )[^\n]*?from '([^']+)'/gm
        )
      ]
        .map((match) => match[1])
        .sort()
    expect(runtimeImports('tower-remove-from-office.ts')).toEqual(['./tower-intent-result'])
    expect(runtimeImports('tower-intent-result.ts')).toEqual([])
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
      { type: 'add-bot', hostId: 'local', botId: 'b1', name: 'Ada', seat: { floor: 1, seat: 2 } }
    ])
    await expect(actions.addBot({ hostId: 'local', botId: 'zz' })).resolves.toMatchObject({
      ok: false,
      reason: 'gone'
    })
    expect(sent).toHaveLength(1)
  })

  it('reports unavailable when there is no bridge', async () => {
    const actions = createTowerActions({ ...base, bridge: () => null })
    await expect(actions.setCommander(null)).resolves.toMatchObject({
      ok: false,
      reason: 'unavailable'
    })
  })
})
