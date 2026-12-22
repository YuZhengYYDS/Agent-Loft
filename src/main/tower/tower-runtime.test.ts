import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'

type FakeWindow = {
  isDestroyed: () => boolean
  webContents: { isDestroyed: () => boolean; send: (channel: string, payload: unknown) => void }
}

const electron = vi.hoisted(() => {
  const windows: FakeWindow[] = []
  const quitListeners: (() => void)[] = []
  return { windows, quitListeners }
})

vi.mock('electron', () => ({
  app: { once: (_event: string, listener: () => void) => electron.quitListeners.push(listener) },
  BrowserWindow: { getAllWindows: () => electron.windows }
}))

import { configureTower, towerService } from './tower-runtime'

const dir = mkdtempSync(join(tmpdir(), 'tower-runtime-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function fakeWindow(state: { closed: boolean }) {
  const received: string[] = []
  const window: FakeWindow = {
    isDestroyed: () => state.closed,
    webContents: {
      isDestroyed: () => state.closed,
      send: (channel, payload) => {
        if (state.closed) {
          throw new Error('Object has been destroyed')
        }
        received.push(`${channel} ${JSON.stringify(payload).slice(0, 31)}`)
      }
    }
  }
  return { received, window }
}

it('tells open windows only and keeps one quit hook', async () => {
  await expect(towerService()).rejects.toThrow('The tower has no profile folder yet')
  configureTower(() => dir)
  const service = await towerService()
  expect(await towerService()).toBe(service)
  expect(electron.quitListeners).toHaveLength(1)

  const first = { closed: false }
  const second = { closed: false }
  const a = fakeWindow(first)
  const b = fakeWindow(second)
  electron.windows.push(a.window, b.window)

  await service.apply({ type: 'add-bot', requestId: 'q1', hostId: 'h1', botId: 'b1', name: 'Ada' })
  second.closed = true
  await service.apply({ type: 'add-bot', requestId: 'q2', hostId: 'h1', botId: 'b2', name: 'Bo' })

  expect(a.received).toEqual([
    'tower:changed {"schemaVersion":1,"revision":1',
    'tower:changed {"schemaVersion":1,"revision":2'
  ])
  expect(b.received).toHaveLength(1)
})

it('still reaches the other windows when one throws on send', async () => {
  const service = await towerService()
  const broken: FakeWindow = {
    isDestroyed: () => false,
    webContents: {
      isDestroyed: () => false,
      send: () => {
        throw new Error('Render frame was disposed')
      }
    }
  }
  const second = fakeWindow({ closed: false })
  const third = fakeWindow({ closed: false })
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  electron.windows.splice(0, electron.windows.length, broken, second.window, third.window)

  const result = await service.apply({
    type: 'add-bot',
    requestId: 'q3',
    hostId: 'h1',
    botId: 'b3',
    name: 'Cy'
  })
  service.publishCollabEvent({
    id: 'e1',
    kind: 'dispatch',
    at: 5,
    fromMemberId: null,
    toMemberId: null,
    title: null,
    evidence: 'worker-state'
  })

  const expected = [
    'tower:changed {"schemaVersion":1,"revision":3',
    'tower:collab-event {"id":"e1","kind":"dispatch","a'
  ]
  expect(result.changed).toBe(true)
  expect(second.received).toEqual(expected)
  expect(third.received).toEqual(expected)
  expect(errors.mock.calls.map(([message]) => message)).toEqual([
    '[tower] could not send tower:changed to a window',
    '[tower] could not send tower:collab-event to a window'
  ])
  errors.mockRestore()
})

it('goes quiet after quit', async () => {
  const service = await towerService()
  const open = fakeWindow({ closed: false })
  electron.windows.splice(0, electron.windows.length, open.window)

  electron.quitListeners[0]()
  await expect(
    service.apply({ type: 'add-bot', requestId: 'q4', hostId: 'h1', botId: 'b4', name: 'Di' })
  ).rejects.toThrow('The tower is closed')
  service.publishCollabEvent({
    id: 'e2',
    kind: 'dispatch',
    at: 6,
    fromMemberId: null,
    toMemberId: null,
    title: null,
    evidence: 'worker-state'
  })
  expect(open.received).toEqual([])
})
