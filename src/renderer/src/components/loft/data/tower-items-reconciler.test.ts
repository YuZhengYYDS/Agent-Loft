import { describe, expect, it } from 'vitest'
import { createItemsReconciler } from './tower-items-reconciler'

const ref = (n: number): { hostId: 'local'; id: string } => ({ hostId: 'local', id: `b${n}` })
const keyOf = (r: { id: string }): string => r.id

function harness() {
  const log: string[] = []
  const reconciler = createItemsReconciler({
    keyOf,
    open: {
      request: (r) => log.push(`open ${r.id}`),
      forget: (key) => log.push(`forget ${key}`)
    },
    commander: {
      subscribe: (r) => {
        log.push(`subscribe ${r.id}`)
        return () => log.push(`unsubscribe ${r.id}`)
      },
      request: (r) => log.push(`commander ${r.id}`)
    }
  })
  return { log, reconciler }
}

describe('items reconciler', () => {
  it('reads each bot once and, when one of 101 is removed, touches only that bot', () => {
    const { log, reconciler } = harness()
    const all = Array.from({ length: 101 }, (_, n) => ref(n))
    reconciler.reconcile(all, 'b0')
    expect(log.filter((l) => l.startsWith('open ')).length).toBe(100)
    expect(log.filter((l) => l.startsWith('commander ')).length).toBe(1)
    log.length = 0
    // Equivalent new objects, then the first (commander) bot removed.
    reconciler.reconcile(
      all.map((r) => ({ ...r })),
      'b0'
    )
    expect(log).toEqual([])
    reconciler.reconcile(
      all.slice(1).map((r) => ({ ...r })),
      ''
    )
    expect(log).toEqual(['unsubscribe b0'])
  })

  it('removing an ordinary bot only lets that bot go; a new commander changes only itself', () => {
    const { log, reconciler } = harness()
    reconciler.reconcile([ref(1), ref(2), ref(3)], 'b1')
    log.length = 0
    reconciler.reconcile([ref(1), ref(3)], 'b1')
    expect(log).toEqual(['forget b2'])
    log.length = 0
    reconciler.reconcile([ref(1), ref(3)], 'b3')
    expect([...log].sort()).toEqual([
      'commander b3',
      'forget b3',
      'open b1',
      'subscribe b3',
      'unsubscribe b1'
    ])
  })
})
