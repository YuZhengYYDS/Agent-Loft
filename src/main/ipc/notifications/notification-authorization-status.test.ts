import { it, expect, vi } from 'vitest'
import { readNotificationAuthorizationStatus } from './notification-authorization-status'

const exec = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({ execFile: exec }))
vi.mock('node:fs/promises', () => ({ access: async () => undefined }))

it('maps isolated helper responses without requesting or delivering notifications', async () => {
  vi.stubGlobal('process', {
    ...process,
    platform: 'darwin',
    execPath: '/fixture/Contents/MacOS/Agent Loft'
  })
  try {
    for (const [raw, status] of [
      ['authorized', 'authorized'],
      ['provisional', 'authorized'],
      ['ephemeral', 'authorized'],
      ['denied', 'denied'],
      ['not-determined', 'not-determined'],
      ['future', 'unknown'],
      ['malformed', null],
      ['timeout', null]
    ] as const) {
      exec.mockImplementationOnce((_path, _args, _options, callback) =>
        callback(
          raw === 'timeout' ? new Error('timeout') : null,
          raw === 'malformed' ? '{' : JSON.stringify({ authorization: raw })
        )
      )
      expect(await readNotificationAuthorizationStatus()).toBe(status)
      expect(exec).toHaveBeenLastCalledWith(
        '/fixture/Contents/MacOS/agent-loft-notification-status',
        [],
        { timeout: 4000 },
        expect.any(Function)
      )
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
