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

it('tells open windows only, keeps one quit hook, and goes quiet after quit', async () => {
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

  electron.quitListeners[0]()
  await expect(
    service.apply({ type: 'add-bot', requestId: 'q3', hostId: 'h1', botId: 'b3', name: 'Cy' })
  ).rejects.toThrow('The tower is closed')
  expect(a.received).toHaveLength(2)
})
