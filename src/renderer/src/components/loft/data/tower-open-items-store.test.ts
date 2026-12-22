import { describe, expect, it } from 'vitest'
import {
  createOpenItemsStore,
  openItemsListParams,
  type OpenItemsRef
} from './tower-open-items-store'
import type { BotItem } from '../../../../../shared/bots/bot-items'

const ref = (n: number): OpenItemsRef => ({ hostId: 'local', id: `bot-${n}` })
const keyOf = (r: OpenItemsRef): string => `${r.hostId}:${r.id}`
const flush = async (): Promise<void> => {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve()
  }
}

describe('open items store', () => {
  it('reads at most four bots at once and finishes all of them', async () => {
    const pending: (() => void)[] = []
    let running = 0
    let peak = 0
    let started = 0
    const store = createOpenItemsStore({
      keyOf,
      read: () => {
        started += 1
        running += 1
        peak = Math.max(peak, running)
        return new Promise<readonly BotItem[]>((resolve) => {
          pending.push(() => {
            running -= 1
            resolve([])
          })
        })
      }
    })
    for (let n = 0; n < 101; n += 1) {
      store.request(ref(n))
    }
    expect(started).toBe(4)
    while (pending.length > 0) {
      pending.shift()!()
      await flush()
    }
    expect(started).toBe(101)
    expect(peak).toBe(4)
    expect(store.snapshot(keyOf(ref(100)))).toEqual([])
  })

  it('asks for open items only, with one Closed row', () => {
    expect(openItemsListParams('bot-7')).toEqual({
      botId: 'bot-7',
      summary: true,
      closedLimit: 1
    })
  })
})
