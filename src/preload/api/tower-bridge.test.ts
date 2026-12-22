import { expect, it, vi } from 'vitest'

type Listener = (event: unknown, payload: unknown) => void

const ipc = vi.hoisted(() => {
  const listeners = new Map<string, Listener[]>()
  const of = (channel: string): Listener[] => listeners.get(channel) ?? []
  return {
    count: (channel: string) => of(channel).length,
    emit: (channel: string, payload: unknown) => {
      for (const listener of of(channel)) {
        listener({}, payload)
      }
    },
    ipcRenderer: {
      invoke: () => Promise.resolve(),
      on: (channel: string, listener: Listener) =>
        listeners.set(channel, [...of(channel), listener]),
      removeListener: (channel: string, listener: Listener) =>
        listeners.set(
          channel,
          of(channel).filter((kept) => kept !== listener)
        )
    }
  }
})

vi.mock('electron', () => ({ ipcRenderer: ipc.ipcRenderer }))

import { towerApi } from './tower-bridge'

it('stops delivering and holds no listener after unsubscribe', () => {
  const states: unknown[] = []
  const events: unknown[] = []
  const offFirst = towerApi.onChanged((state) => states.push(['first', state.revision]))
  const offSecond = towerApi.onChanged((state) => states.push(['second', state.revision]))
  const offCollab = towerApi.onCollabEvent((event) => events.push(event.id))
  expect(ipc.count('tower:changed')).toBe(2)
  expect(ipc.count('tower:collab-event')).toBe(1)

  ipc.emit('tower:changed', { revision: 1 })
  ipc.emit('tower:collab-event', { id: 'e1' })
  offFirst()
  ipc.emit('tower:changed', { revision: 2 })
  offFirst()
  offSecond()
  offCollab()
  ipc.emit('tower:changed', { revision: 3 })
  ipc.emit('tower:collab-event', { id: 'e2' })

  expect(states).toEqual([
    ['first', 1],
    ['second', 1],
    ['second', 2]
  ])
  expect(events).toEqual(['e1'])
  expect(ipc.count('tower:changed')).toBe(0)
  expect(ipc.count('tower:collab-event')).toBe(0)
})
